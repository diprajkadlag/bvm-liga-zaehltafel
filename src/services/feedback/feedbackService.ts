import {
  FeedbackArraySchema,
  FeedbackEntrySchema,
} from '../../domain/schemas';
import { getStoredCaptainPinToken } from '../auth/pinAuth';
import {
  getFirebaseEnvConfig,
  stripUndefined,
} from '../data/firebaseAdapter';
import { attachCaptainProofToBatch } from '../data/firestoreAuthProof';
import { getFirestoreClient as connectToFirestore } from '../data/firestoreClient';
import type {
  FeedbackCategory,
  FeedbackEntry,
  FeedbackStatus,
  FeedbackSyncMeta,
  FeedbackSyncSource,
} from '../../types/feedback';

export const FEEDBACK_LOCAL_KEY = 'bvm_zaehl_v1_feedback';
export const FEEDBACK_AUTHOR_KEY = 'bvm_zaehl_feedback_author';

const FIRESTORE_FEEDBACK_TIMEOUT_MS = 6000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = globalThis.setTimeout(
      () => reject(new Error(`Zeitüberschreitung nach ${Math.round(ms / 1000)}s (Timeout)`)),
      ms,
    );
    promise.then(
      (val) => {
        globalThis.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        globalThis.clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function extractErrorReason(err: unknown): string {
  if (!err || typeof err !== 'object') {
    return String(err || 'Unbekannter Fehler');
  }
  const code = 'code' in err && err.code ? String(err.code) : '';
  const message = 'message' in err && err.message ? String(err.message) : '';
  if (code.includes('permission-denied')) return 'permission-denied';
  if (code.includes('unavailable')) return 'unavailable (Server nicht erreichbar)';
  if (message.toLowerCase().includes('timeout')) return 'timeout';
  if (code) return code;
  return message.slice(0, 140) || 'Unbekannter Fehler';
}

function readLocalFeedback(): FeedbackEntry[] {
  try {
    const raw = localStorage.getItem(FEEDBACK_LOCAL_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    const valid = FeedbackArraySchema.safeParse(parsed);
    if (!valid.success) {
      localStorage.removeItem(FEEDBACK_LOCAL_KEY);
      return [];
    }
    return valid.data.sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  } catch {
    return [];
  }
}

function writeLocalFeedback(entries: FeedbackEntry[]): void {
  try {
    localStorage.setItem(FEEDBACK_LOCAL_KEY, JSON.stringify(entries));
  } catch {
    // Ignore quota / restricted browsing errors
  }
}

export function readSavedAuthorName(): string {
  try {
    return localStorage.getItem(FEEDBACK_AUTHOR_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveAuthorName(name: string): void {
  try {
    if (name.trim()) {
      localStorage.setItem(FEEDBACK_AUTHOR_KEY, name.trim().slice(0, 60));
    }
  } catch {
    // Ignore storage errors
  }
}

function mergeFeedbackLists(
  cloudEntries: FeedbackEntry[],
  localEntries: FeedbackEntry[],
): FeedbackEntry[] {
  const byId = new Map<string, FeedbackEntry>();
  for (const e of localEntries) {
    byId.set(e.id, e);
  }
  for (const e of cloudEntries) {
    const local = byId.get(e.id);
    if (!local) {
      byId.set(e.id, e);
      continue;
    }
    const cloudTime = new Date(e.updatedAt ?? e.createdAt).getTime();
    const localTime = new Date(local.updatedAt ?? local.createdAt).getTime();
    if (cloudTime >= localTime) {
      byId.set(e.id, e);
    }
  }
  return Array.from(byId.values()).sort(
    (a, b) =>
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
}

// Tracks latest confirmed Firestore document IDs so unsynced local entries can be retried cleanly
let lastKnownCloudIds = new Set<string>();
let autoFlushInFlight = false;
const attemptedAutoFlushIds = new Set<string>();

async function getFirestoreClient() {
  const cfg = getFirebaseEnvConfig();
  return cfg ? connectToFirestore(cfg) : null;
}

function isPermissionDenied(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = 'code' in err ? String(err.code) : '';
  const msg = 'message' in err ? String(err.message) : '';
  return (
    code.includes('permission-denied') ||
    msg.toLowerCase().includes('missing or insufficient permissions')
  );
}

async function uploadEntryToFirestore(entry: FeedbackEntry): Promise<void> {
  const validated = FeedbackEntrySchema.parse(entry);
  const client = await withTimeout(
    getFirestoreClient(),
    FIRESTORE_FEEDBACK_TIMEOUT_MS,
  );
  if (!client) {
    throw new Error('Firebase nicht konfiguriert');
  }
  const { db, fs } = client;
  const payload = { ...validated };
  if (!payload.area) {
    delete payload.area;
  }
  await withTimeout(
    fs.setDoc(fs.doc(db, 'feedback', validated.id), stripUndefined(payload)),
    FIRESTORE_FEEDBACK_TIMEOUT_MS,
  );
  lastKnownCloudIds.add(validated.id);
}

/**
 * Retries uploading any locally stored feedback entries not yet confirmed in Firestore.
 * Because `firestore.rules` forbids deletion (`allow delete: if false`), every synced
 * entry (including `archived`) stays present in the cloud snapshot.
 */
export async function syncPendingFeedbackToCloud(): Promise<{
  syncedCount: number;
  failedCount: number;
  source: FeedbackSyncSource;
  unsyncedIds: string[];
  lastError?: string;
}> {
  const localEntries = readLocalFeedback();
  const hasFirebase = Boolean(getFirebaseEnvConfig());
  if (!hasFirebase) {
    return {
      syncedCount: 0,
      failedCount: 0,
      source: 'local',
      unsyncedIds: [],
    };
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const unsyncedIds = localEntries
      .filter((e) => !lastKnownCloudIds.has(e.id))
      .map((e) => e.id);
    return {
      syncedCount: 0,
      failedCount: unsyncedIds.length,
      source: 'offline',
      unsyncedIds,
      lastError: 'Browser ist offline',
    };
  }

  const pending = localEntries.filter((e) => !lastKnownCloudIds.has(e.id));
  if (pending.length === 0) {
    return {
      syncedCount: 0,
      failedCount: 0,
      source: 'live',
      unsyncedIds: [],
    };
  }

  let syncedCount = 0;
  let failedCount = 0;
  let lastError: string | undefined;
  let rulesNeeded = false;

  for (const entry of pending) {
    try {
      await uploadEntryToFirestore(entry);
      syncedCount++;
    } catch (err) {
      failedCount++;
      lastError = extractErrorReason(err);
      if (isPermissionDenied(err)) {
        rulesNeeded = true;
      }
    }
  }

  const unsyncedIds = readLocalFeedback()
    .filter((e) => !lastKnownCloudIds.has(e.id))
    .map((e) => e.id);

  return {
    syncedCount,
    failedCount,
    source: rulesNeeded ? 'rules_needed' : failedCount > 0 ? 'offline' : 'live',
    unsyncedIds,
    lastError,
  };
}

export function subscribeFeedback(
  onUpdate: (
    entries: FeedbackEntry[],
    source: FeedbackSyncSource,
    meta?: FeedbackSyncMeta,
  ) => void,
): () => void {
  let active = true;
  let unsubscribeSnapshot: (() => void) | null = null;
  let latestCloudEntries: FeedbackEntry[] = [];
  let lastError: string | undefined;

  const emitSnapshot = (
    cloudEntries: FeedbackEntry[],
    source: FeedbackSyncSource,
    cloudIdsConfirmed: boolean,
  ) => {
    const localEntries = readLocalFeedback();
    const merged = mergeFeedbackLists(cloudEntries, localEntries);
    const unsyncedIds = cloudIdsConfirmed
      ? localEntries
          .filter((e) => !lastKnownCloudIds.has(e.id))
          .map((e) => e.id)
      : [];
    onUpdate(merged, source, {
      source,
      unsyncedIds,
      lastError,
    });
  };

  const localNow = readLocalFeedback();
  const hasFirebase = Boolean(getFirebaseEnvConfig());
  onUpdate(localNow, hasFirebase ? 'offline' : 'local', {
    source: hasFirebase ? 'offline' : 'local',
    unsyncedIds: [],
  });

  if (!hasFirebase) {
    return () => {
      active = false;
    };
  }

  const tryAutoFlush = (cloudEntries: FeedbackEntry[]) => {
    if (autoFlushInFlight) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    const toRetry = readLocalFeedback().filter(
      (e) =>
        !lastKnownCloudIds.has(e.id) && !attemptedAutoFlushIds.has(e.id),
    );
    if (toRetry.length === 0) return;

    autoFlushInFlight = true;
    for (const item of toRetry) {
      attemptedAutoFlushIds.add(item.id);
    }

    void syncPendingFeedbackToCloud()
      .then((res) => {
        if (!active) return;
        lastError = res.lastError;
        emitSnapshot(cloudEntries, res.source, true);
      })
      .finally(() => {
        autoFlushInFlight = false;
      });
  };

  const handleOnline = () => {
    if (!active) return;
    attemptedAutoFlushIds.clear();
    tryAutoFlush(latestCloudEntries);
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('online', handleOnline);
  }

  void getFirestoreClient()
    .then((client) => {
      if (!active || !client) return;
      const { db, fs } = client;
      const q = fs.query(
        fs.collection(db, 'feedback'),
        fs.orderBy('createdAt', 'desc'),
      );
      unsubscribeSnapshot = fs.onSnapshot(
        q,
        { includeMetadataChanges: true },
        (snapshot) => {
          if (!active) return;
          const cloudEntries: FeedbackEntry[] = [];
          const nextCloudIds = new Set<string>();
          snapshot.forEach((docSnap) => {
            nextCloudIds.add(docSnap.id);
            const parsed = FeedbackEntrySchema.safeParse({
              ...docSnap.data(),
              id: docSnap.id,
            });
            if (parsed.success) {
              cloudEntries.push(parsed.data);
            }
          });
          latestCloudEntries = cloudEntries;

          const isOnline =
            typeof navigator === 'undefined' ? true : navigator.onLine;
          const isServerSnapshot = !snapshot.metadata.fromCache;

          if (isServerSnapshot) {
            lastKnownCloudIds = nextCloudIds;
            lastError = undefined;
          }

          const source: FeedbackSyncSource = !isOnline
            ? 'offline'
            : snapshot.metadata.fromCache
              ? 'local'
              : 'live';

          emitSnapshot(cloudEntries, source, isServerSnapshot);

          if (isServerSnapshot) {
            tryAutoFlush(cloudEntries);
          }
        },
        (err) => {
          if (!active) return;
          lastError = extractErrorReason(err);
          const source: FeedbackSyncSource = isPermissionDenied(err)
            ? 'rules_needed'
            : 'offline';
          emitSnapshot(latestCloudEntries, source, lastKnownCloudIds.size > 0);
        },
      );
    })
    .catch((err) => {
      if (!active) return;
      lastError = extractErrorReason(err);
      emitSnapshot(latestCloudEntries, 'offline', false);
    });

  return () => {
    active = false;
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', handleOnline);
    }
    unsubscribeSnapshot?.();
  };
}

export interface SubmitFeedbackInput {
  authorName: string;
  category: FeedbackCategory;
  area?: string;
  message: string;
}

export async function submitFeedback(
  input: SubmitFeedbackInput,
): Promise<{
  ok: boolean;
  entry?: FeedbackEntry;
  source?: FeedbackSyncSource;
  syncError?: string;
  error?: string;
}> {
  const id = `fb-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const candidate: FeedbackEntry = {
    id,
    authorName: input.authorName.trim(),
    category: input.category,
    ...(input.area?.trim() ? { area: input.area.trim() } : {}),
    message: input.message.trim(),
    status: 'open',
    createdAt: new Date().toISOString(),
  };

  const validation = FeedbackEntrySchema.safeParse(candidate);
  if (!validation.success) {
    return {
      ok: false,
      error: validation.error.issues[0]?.message ?? 'Eingabe ungültig.',
    };
  }

  const entry = validation.data;
  saveAuthorName(entry.authorName);

  // Optimistic local save so feedback is never lost on poor gym WiFi
  const localNext = [entry, ...readLocalFeedback()];
  writeLocalFeedback(localNext);

  if (!getFirebaseEnvConfig()) {
    return { ok: true, entry, source: 'local' };
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: true,
      entry,
      source: 'offline',
      syncError: 'Browser ist offline',
    };
  }

  try {
    await uploadEntryToFirestore(entry);
    return { ok: true, entry, source: 'live' };
  } catch (err) {
    return {
      ok: true,
      entry,
      source: isPermissionDenied(err) ? 'rules_needed' : 'offline',
      syncError: extractErrorReason(err),
    };
  }
}

export async function updateFeedbackStatus(
  entry: FeedbackEntry,
  nextStatus: FeedbackStatus,
): Promise<{
  entry: FeedbackEntry;
  source: FeedbackSyncSource;
  syncError?: string;
}> {
  const previousLocal = readLocalFeedback();
  const updated: FeedbackEntry = {
    ...entry,
    status: nextStatus,
    updatedAt: new Date().toISOString(),
  };

  if (!getFirebaseEnvConfig()) {
    const localNext = previousLocal.map((e) =>
      e.id === entry.id ? updated : e,
    );
    if (!localNext.some((e) => e.id === entry.id)) {
      localNext.unshift(updated);
    }
    writeLocalFeedback(localNext);
    return { entry: updated, source: 'local' };
  }

  const pinToken = getStoredCaptainPinToken();
  if (!pinToken) {
    return {
      entry,
      source: 'rules_needed',
      syncError: 'Kapitän-PIN erforderlich',
    };
  }

  const localNext = previousLocal.map((e) =>
    e.id === entry.id ? updated : e,
  );
  if (!localNext.some((e) => e.id === entry.id)) {
    localNext.unshift(updated);
  }
  writeLocalFeedback(localNext);

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      entry: updated,
      source: 'offline',
      syncError: 'Browser ist offline',
    };
  }

  try {
    const client = await withTimeout(
      getFirestoreClient(),
      FIRESTORE_FEEDBACK_TIMEOUT_MS,
    );
    if (!client) {
      return { entry: updated, source: 'local' };
    }
    const { db, fs } = client;
    const batch = fs.writeBatch(db);
    const authNonce = attachCaptainProofToBatch(
      fs,
      db,
      batch,
      `feedback/${entry.id}`,
      pinToken,
      updated.updatedAt,
    );
    batch.update(
      fs.doc(db, 'feedback', entry.id),
      stripUndefined({
        status: nextStatus,
        updatedAt: updated.updatedAt,
        authNonce,
      }),
    );
    await withTimeout(batch.commit(), FIRESTORE_FEEDBACK_TIMEOUT_MS);
    return { entry: updated, source: 'live' };
  } catch (err) {
    if (isPermissionDenied(err)) {
      writeLocalFeedback(previousLocal);
      return {
        entry,
        source: 'rules_needed',
        syncError: extractErrorReason(err),
      };
    }
    return {
      entry: updated,
      source: 'offline',
      syncError: extractErrorReason(err),
    };
  }
}

const CATEGORY_HEADINGS: Record<FeedbackCategory, string> = {
  bug: 'Fehler / Bugs',
  improvement: 'Verbesserungen',
  suggestion: 'Vorschläge',
  praise: 'Lob',
};

/**
 * Formats all open feedback entries as crisp Markdown so the maintainer can
 * paste the entire club backlog into chat in one tap.
 */
export function formatOpenFeedbackForChat(entries: FeedbackEntry[]): string {
  const openItems = entries.filter((e) => e.status === 'open');
  if (openItems.length === 0) {
    return 'Aktuell gibt es kein offenes Feedback in BVM Liga.';
  }

  const sections: string[] = ['# Offenes BVM Liga Feedback'];
  for (const cat of ['bug', 'improvement', 'suggestion', 'praise'] as const) {
    const group = openItems.filter((e) => e.category === cat);
    if (group.length === 0) continue;
    sections.push(`\n## ${CATEGORY_HEADINGS[cat]} (${group.length})`);
    for (const item of group) {
      const areaTag = item.area ? ` [${item.area}]` : '';
      sections.push(`- **${item.authorName}**${areaTag}: ${item.message}`);
    }
  }
  return sections.join('\n');
}
