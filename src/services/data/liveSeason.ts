/**
 * The matches of one season in the database mode. The app shows the official
 * data, on top of it the entries in the database, and on top of them the own
 * entries that still wait on this device.
 */
import type { Tie } from '../../types/domain';
import type { SyncStatus } from '../../types/sync';
import {
  CAPTAIN_UNLOCKED_EVENT,
  getStoredCaptainPinToken,
} from '../auth/pinAuth';
import { writeCaptainGuestToken } from './firestoreAuthProof';
import {
  getFirestoreClient,
  isInvalidEntry,
  isRefusedByRules,
  withTimeout,
  type FirebaseConfigEnv,
} from './firestoreClient';
import { readLocalGuestLineup } from './guestLineupStorage';
import {
  clearLiveCopy,
  readLiveCopy,
  removeLiveDocs,
  removeOldCopy,
  storeLiveDoc,
  storeReadMark,
} from './liveCopy';
import {
  findChanges,
  isNewer,
  pickMatch,
  savedTime,
  toMs,
  toTie,
  withEntries,
  type LiveDoc,
  type WaitingEntry,
} from './liveDoc';
import { LiveReader, type ReadResult } from './liveReader';
import { writeEntries } from './liveWriter';
import {
  addWaitingEntries,
  clearWaitingEntries,
  getPendingQueueStorageKey,
  readWaitingEntries,
  removeWaitingEntries,
} from './offlineQueue';

const WRITE_TIMEOUT_MS = 4_500;
const FIRST_RETRY_MS = 5_000;
const LAST_RETRY_MS = 60_000;
/** Points go out together: each write costs one read on every phone that listens. */
const PAUSE_MS = 5_000;
/** An app in the background does not listen. This saves reads, too. */
const STOP_WHEN_HIDDEN_MS = 30_000;
/** So many versions of a match can still be the start of a change. */
const KEPT_VERSIONS = 20;

type Change = Pick<WaitingEntry, 'field' | 'value'>;
type OnUpdate = (ties: Tie[], status: SyncStatus) => void;

interface Shown {
  official: Tie | undefined;
  doc: LiveDoc | undefined;
  waitingKey: string;
  tie: Tie | undefined;
  /** Also the last versions before `tie`. The newest one is at the end. */
  versions: Tie[];
}

/** The season on the screen. The guest link uses its waiting list, too. */
const openSeasons = new Map<string, LiveSeason>();

export const getOpenSeason = (seasonId: string): LiveSeason | undefined =>
  openSeasons.get(seasonId);

export class LiveSeason {
  private officialById = new Map<string, Tie>();
  private docs: Map<string, LiveDoc>;
  private readonly shown = new Map<string, Shown>();
  private ties: Tie[] = [];
  private keepsCopy = true;

  private isArchived = false;
  private onUpdate: OnUpdate | undefined;
  private onError: ((err: Error) => void) | undefined;
  private readonly reader: LiveReader;
  private hiddenTimer: ReturnType<typeof setTimeout> | undefined;
  private isConnected = false;
  /** The database ended the connection, e.g. because of the daily limit. */
  private isBroken = false;

  private sending = Promise.resolve();
  private sendTimer: ReturnType<typeof setTimeout> | undefined;
  private retryMs = FIRST_RETRY_MS;
  private lastSendAt = 0;
  private hasFailed = false;
  /** The rules refused the last write: the waiting entries need the right PIN. */
  private isRefused = false;

  constructor(
    private readonly config: FirebaseConfigEnv,
    readonly seasonId: string,
  ) {
    const { docs, mark } = readLiveCopy(seasonId);
    this.docs = docs;
    this.reader = new LiveReader(
      config,
      seasonId,
      mark,
      (result) => this.take(result),
      (err) => {
        this.isBroken = true;
        this.onError?.(err);
        this.emit();
      },
    );
  }

  /** Shows the season. The caller gets the function that ends it. */
  open(
    officialTies: Tie[],
    isArchived: boolean,
    onUpdate: OnUpdate,
    onError?: (err: Error) => void,
  ): () => void {
    this.officialById = new Map(officialTies.map((tie) => [tie.id, tie]));
    this.isArchived = isArchived;
    this.onUpdate = onUpdate;
    this.onError = onError;
    // The badge is not green before the entries of the last time are sent
    this.hasFailed = this.readWaiting().length > 0;
    openSeasons.set(this.seasonId, this);
    this.emit();

    const handleOffline = () => this.emit();
    const handleOtherTab = (event: StorageEvent) => {
      if (event.key === getPendingQueueStorageKey(this.seasonId)) this.emit();
    };
    const connect = () => {
      clearTimeout(this.hiddenTimer);
      if (document.visibilityState === 'hidden') {
        this.hiddenTimer = setTimeout(
          () => this.reader.stop(),
          STOP_WHEN_HIDDEN_MS,
        );
      } else {
        void this.reader.start();
      }
      void this.send();
    };
    window.addEventListener('online', connect);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('storage', handleOtherTab);
    window.addEventListener(CAPTAIN_UNLOCKED_EVENT, connect);
    document.addEventListener('visibilitychange', connect);
    connect();

    return () => {
      window.removeEventListener('online', connect);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('storage', handleOtherTab);
      window.removeEventListener(CAPTAIN_UNLOCKED_EVENT, connect);
      document.removeEventListener('visibilitychange', connect);
      clearTimeout(this.hiddenTimer);
      this.reader.stop();
      this.isConnected = false;
      this.onUpdate = undefined;
      openSeasons.delete(this.seasonId);
      // The last points do not wait until the captain comes back to this season
      void this.send();
    };
  }

  /**
   * Saves what the captain changed in the match. Points (`canWait`) go out
   * together with the next ones when the last sending was a moment ago.
   */
  async save(
    tie: Tie,
    { before = this.findVersion(tie), canWait = false } = {},
  ): Promise<{ tie: Tie; status: SyncStatus }> {
    const shown = this.shown.get(tie.id)?.tie;
    const missing = new Set(findChanges(shown, tie).map((c) => c.field));
    const changes = findChanges(before, tie);
    this.enter(
      tie,
      changes.filter((change) => missing.has(change.field)),
    );

    const pause = this.lastSendAt + PAUSE_MS - Date.now();
    if (canWait && pause > 0) this.sendLater(pause);
    else await this.send();
    return {
      tie: this.shown.get(tie.id)?.tie ?? tie,
      status: this.getStatus(),
    };
  }

  /** The version of the match that the page had when the captain changed it. */
  findVersion({ id, updatedAt }: Tie): Tie | undefined {
    const shown = this.shown.get(id);
    return (
      shown?.versions.filter((v) => v.updatedAt === updatedAt).at(-1) ??
      shown?.tie
    );
  }

  /** Removes the entries of the captains, so that the official state shows. */
  async reset(tieId: string): Promise<SyncStatus> {
    const tie = this.shown.get(tieId)?.tie;
    if (!tie) return this.getStatus();
    const entries = this.enter(tie, [{ field: 'reset', value: null }]);
    await this.send();
    const status = this.getStatus();
    if (status === 'sync_error') {
      removeWaitingEntries(this.seasonId, entries);
      this.emit();
    }
    return status;
  }

  /** For the link of the opponent. `true` when the database has the entry. */
  async saveForGuest(
    tieId: string,
    field: 'guestLink' | 'guestLineup',
    value: string | null,
  ): Promise<boolean> {
    const tie = this.shown.get(tieId)?.tie;
    if (!tie) return false;
    const [entry] = this.enter(tie, [{ field, value }]);
    await this.send();
    return !this.readWaiting(tieId).some(
      (e) => e.field === field && e.changedAt === entry!.changedAt,
    );
  }

  /**
   * Takes over the matches of an exported file with the time of the file, so what
   * is newer here stays. Gives back the number of the changed matches.
   */
  async import(ties: Tie[]): Promise<number> {
    const entries = ties.flatMap((tie) => {
      const entered = this.getEntered(tie.id);
      return findChanges(this.shown.get(tie.id)?.tie, tie)
        .map((change) => ({
          ...change,
          changedAt: tie.updatedAt,
          match: pickMatch(tie),
        }))
        .filter(
          (entry) =>
            entry.value !== null &&
            entry.value !== 'scheduled' &&
            isNewer(entry, entered),
        );
    });
    addWaitingEntries(this.seasonId, entries);
    this.emit();
    await this.send();
    return new Set(entries.map((entry) => entry.match.id)).size;
  }

  /** Removes all that this device knows. After that it reads everything again. */
  clear(): void {
    clearWaitingEntries(this.seasonId);
    clearLiveCopy(this.seasonId);
    this.docs = new Map();
    this.reader.mark = undefined;
    this.emit();
  }

  getTies(): Tie[] {
    const waitingById = new Map<string, WaitingEntry[]>();
    for (const entry of this.readWaiting()) {
      const { id } = entry.match;
      waitingById.set(id, [...(waitingById.get(id) ?? []), entry]);
    }
    const ids = new Set([
      ...this.officialById.keys(),
      ...this.docs.keys(),
      ...waitingById.keys(),
    ]);
    const ties = [...ids]
      .flatMap((id) => this.show(id, waitingById.get(id) ?? []) ?? [])
      .sort((a, b) => toMs(a.scheduledAt) - toMs(b.scheduledAt));
    const isSame =
      ties.length === this.ties.length &&
      ties.every((tie, index) => tie === this.ties[index]);
    if (!isSame) this.ties = ties;
    return this.ties;
  }

  private readWaiting(tieId?: string): WaitingEntry[] {
    if (this.isArchived) return [];
    const waiting = readWaitingEntries(this.seasonId);
    return tieId ? waiting.filter((e) => e.match.id === tieId) : waiting;
  }

  /** The database with the waiting entries. */
  private getEntered(tieId: string): LiveDoc | undefined {
    const doc = this.docs.get(tieId);
    const waiting = this.readWaiting(tieId);
    return waiting.length > 0 ? withEntries(doc, waiting) : doc;
  }

  /** A match without a change stays the same object, so the page draws less. */
  private show(id: string, waiting: WaitingEntry[]): Tie | undefined {
    const official = this.officialById.get(id);
    const doc = this.docs.get(id);
    const waitingKey = waiting.map((e) => e.field + e.changedAt).join();
    const last = this.shown.get(id);
    if (
      last?.official === official &&
      last?.doc === doc &&
      last?.waitingKey === waitingKey
    ) {
      return last.tie;
    }

    let tie = toTie(official, doc, waiting);
    let versions = last?.versions ?? [];
    const toText = (version: Tie) =>
      JSON.stringify({ ...version, updatedAt: '' });
    if (tie && last?.tie && tie !== official && toText(tie) === toText(last.tie)) {
      tie = last.tie;
    } else if (tie) {
      // `findVersion` finds a version by its time, so each one has its own
      while (
        tie !== official &&
        versions.some((version) => version.updatedAt === tie!.updatedAt)
      ) {
        const updatedAt = new Date(toMs(tie.updatedAt) + 1).toISOString();
        tie = { ...tie, updatedAt };
      }
      versions = [...versions, tie].slice(-KEPT_VERSIONS);
    }
    this.shown.set(id, { official, doc, waitingKey, tie, versions });
    return tie;
  }

  /** Puts the changes into the waiting list. The screen shows them at once. */
  private enter(tie: Tie, changes: Change[]): WaitingEntry[] {
    const { id } = tie;
    const match = {
      ...pickMatch(tie),
      status: this.officialById.get(id)?.status ?? tie.status,
    };
    const entered = this.getEntered(id);
    const guestTime = toMs(readLocalGuestLineup(this.seasonId, id)?.updatedAt);
    const opponentNames = tie.isHome ? '.awayPlayers' : '.homePlayers';
    const entries = changes.map(({ field, value }) => {
      // This entry replaces the known one, also when the clock of another phone is fast
      const isForGuest = field === 'guestLineup' || field.endsWith(opponentNames);
      const knownTime = Math.max(
        savedTime({ field, match }, entered),
        isForGuest ? guestTime : -Infinity,
      );
      const time = Math.max(Date.now(), knownTime + 1);
      return { field, value, changedAt: new Date(time).toISOString(), match };
    });
    if (entries.length > 0) addWaitingEntries(this.seasonId, entries);
    this.emit();
    return entries;
  }

  private emit(): void {
    this.onUpdate?.(this.getTies(), this.getStatus());
  }

  private getStatus(): SyncStatus {
    const isWaiting = this.readWaiting().length > 0;
    if (isWaiting && this.isRefused) return 'sync_error';
    if (!navigator.onLine || this.isBroken || (isWaiting && this.hasFailed)) {
      return 'offline_queued';
    }
    return this.isConnected ? 'synced_live' : 'idle';
  }

  /** Takes over what the database sent. */
  private take(result: ReadResult): void {
    const { docs, deletedIds, isComplete, isFromServer, mark } = result;
    const gone = isComplete
      ? [...this.docs.keys()].filter((id) => !docs.some((d) => d.id === id))
      : deletedIds;
    for (const id of gone) this.docs.delete(id);
    if (gone.length > 0) removeLiveDocs(this.seasonId, gone);
    if (isComplete) {
      this.docs.clear();
      removeOldCopy(this.seasonId);
    }
    for (const doc of docs) this.keep(doc);
    if (mark && this.keepsCopy) storeReadMark(this.seasonId, mark);
    this.isConnected = isFromServer;
    if (isFromServer) this.isBroken = false;
    this.emit();
  }

  private keep(doc: LiveDoc): void {
    // The answer to an own entry and the listener can come in any order
    if (doc.revision < (this.docs.get(doc.id)?.revision ?? 0)) return;
    this.docs.set(doc.id, doc);
    this.keepsCopy &&= storeLiveDoc(this.seasonId, doc);
    const done = this.readWaiting(doc.id).filter((e) => !isNewer(e, doc));
    if (done.length > 0) removeWaitingEntries(this.seasonId, done);
  }

  private sendLater(ms: number): void {
    if (this.onUpdate) this.sendTimer ??= setTimeout(() => void this.send(), ms);
  }

  private send(): Promise<void> {
    clearTimeout(this.sendTimer);
    this.sendTimer = undefined;
    this.sending = this.sending.then(() => this.sendAll());
    return this.sending;
  }

  private async sendAll(): Promise<void> {
    const ids = new Set(this.readWaiting().map((entry) => entry.match.id));
    if (ids.size > 0) {
      const pinToken = getStoredCaptainPinToken();
      this.lastSendAt = Date.now();
      this.isRefused = !pinToken;
      this.hasFailed = !navigator.onLine;
      for (const id of pinToken ? ids : []) {
        if (this.hasFailed) break;
        try {
          // The list again, because the captain can enter something at any time
          await this.sendEntries(this.readWaiting(id), pinToken!);
        } catch (err) {
          if (isRefusedByRules(err)) this.isRefused = true;
          else this.hasFailed = true;
        }
      }
    }
    if (ids.size > 0 && this.hasFailed) {
      this.sendLater(this.retryMs);
      this.retryMs = Math.min(this.retryMs * 2, LAST_RETRY_MS);
    } else {
      this.retryMs = FIRST_RETRY_MS;
    }
    this.emit();
  }

  private async sendEntries(
    entries: WaitingEntry[],
    pinToken: string,
  ): Promise<void> {
    if (entries.length === 0) return;
    const write = async () => {
      const client = await getFirestoreClient(this.config);
      const doc = await writeEntries(client, this.seasonId, entries, pinToken);
      // This also counts when the answer comes after the timeout
      removeWaitingEntries(this.seasonId, entries);
      for (const { field, value, match } of entries) {
        // The captain keeps the link until the opponent cannot use it any more
        if (field === 'guestLink' && value === null) {
          writeCaptainGuestToken(this.seasonId, match.id, null);
        }
      }
      if (doc) this.keep(doc);
      this.isConnected = true;
      this.emit();
    };
    try {
      await withTimeout(write(), WRITE_TIMEOUT_MS);
    } catch (err) {
      if (!isInvalidEntry(err)) throw err;
      if (entries.length > 1) {
        for (const entry of entries) await this.sendEntries([entry], pinToken);
        return;
      }
      // An entry that the database can never take must not hold back the others
      console.warn('[firebase] Ungültiger Eintrag entfernt:', entries[0], err);
      removeWaitingEntries(this.seasonId, entries);
    }
  }
}
