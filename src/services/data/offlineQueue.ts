/**
 * The entries of a captain that are not in the database yet. Every entry goes
 * here first, so nothing is lost when the app closes or the reception is bad.
 */
import type { DisciplineCode } from '../../types/domain';
import {
  parseLiveDoc,
  toEntries,
  WaitingEntrySchema,
  type WaitingEntry,
} from './liveDoc';

/** When the browser refuses to store something, the list lives in the memory. */
const inMemory = new Map<string, WaitingEntry[]>();

export function getPendingQueueStorageKey(seasonId: string): string {
  return `bvm_zaehl_pending_queue_${seasonId}`;
}

/** Older versions stored a copy of the whole match for each entry. */
function readOldEntry(item: {
  disciplineCode?: DisciplineCode;
  tieSnapshot?: unknown;
}): WaitingEntry[] {
  const doc = parseLiveDoc(item.tieSnapshot);
  return (doc ? toEntries(doc) : []).filter(({ field }) =>
    item.disciplineCode
      ? field.startsWith(`${item.disciplineCode}.`)
      : // The copy does not have the code of the link
        field !== 'guestLink',
  );
}

export function readWaitingEntries(seasonId: string): WaitingEntry[] {
  const kept = inMemory.get(seasonId);
  if (kept) return kept;
  try {
    const raw = localStorage.getItem(getPendingQueueStorageKey(seasonId));
    const items: unknown = JSON.parse(raw ?? '[]');
    if (!Array.isArray(items)) return [];
    return items.flatMap((item) => {
      if (item?.tieSnapshot) return readOldEntry(item);
      const entry = WaitingEntrySchema.safeParse(item);
      return entry.success ? [entry.data] : [];
    });
  } catch {
    return [];
  }
}

function writeWaitingEntries(seasonId: string, entries: WaitingEntry[]): void {
  try {
    const key = getPendingQueueStorageKey(seasonId);
    if (entries.length === 0) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(entries));
    inMemory.delete(seasonId);
  } catch {
    inMemory.set(seasonId, entries);
  }
}

const isSamePart = (a: WaitingEntry, b: WaitingEntry) =>
  a.match.id === b.match.id && a.field === b.field;

/** A new entry replaces the older one for the same part of the match. */
export function addWaitingEntries(
  seasonId: string,
  entries: WaitingEntry[],
): void {
  const others = readWaitingEntries(seasonId).filter(
    (old) => !entries.some((entry) => isSamePart(entry, old)),
  );
  writeWaitingEntries(seasonId, [...others, ...entries]);
}

/** An entry that the captain replaced in the meantime stays in the list. */
export function removeWaitingEntries(
  seasonId: string,
  sent: WaitingEntry[],
): void {
  writeWaitingEntries(
    seasonId,
    readWaitingEntries(seasonId).filter(
      (entry) =>
        !sent.some(
          (s) => isSamePart(s, entry) && s.changedAt === entry.changedAt,
        ),
    ),
  );
}

export function clearWaitingEntries(seasonId: string): void {
  writeWaitingEntries(seasonId, []);
}

/** One save of a line-up has many entries, but it counts once. */
export function countWaitingSaves(seasonId: string): number {
  return new Set(
    readWaitingEntries(seasonId).map((e) => `${e.match.id} ${e.changedAt}`),
  ).size;
}
