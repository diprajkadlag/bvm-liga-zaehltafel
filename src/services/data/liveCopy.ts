/**
 * The last known state of the database on this device. With it the app shows the
 * results without reception, and it reads only what changed since then.
 */
import { z } from 'zod';
import type { Tie } from '../../types/domain';
import { parseLiveDoc, type LiveDoc } from './liveDoc';
import { readLocalOverrides, writeLocalOverrides } from './localAdapter';

/** How far this device has read the database. */
const ReadMarkSchema = z.object({
  /** Server time of the last change, and the match that has it. */
  seconds: z.number(),
  nanoseconds: z.number(),
  tieId: z.string(),
  completeReadAt: z.number(),
});
export type ReadMark = z.infer<typeof ReadMarkSchema>;

const getMarkKey = (seasonId: string) => `bvm_zaehl_live_${seasonId}`;
const getDocKey = (seasonId: string, tieId: string) =>
  `${getMarkKey(seasonId)}_${tieId}`;

/** The first version of the app kept the database together with the local entries. */
const isOldCopy = (tie: Tie) => tie.syncSource === 'firebase';

/** The old copy is only for a first start without reception. */
export function removeOldCopy(seasonId: string): void {
  const all = Object.entries(readLocalOverrides(seasonId));
  const own = all.filter(([, tie]) => !isOldCopy(tie));
  if (own.length < all.length) {
    writeLocalOverrides(Object.fromEntries(own), seasonId);
  }
}

export function readLiveCopy(seasonId: string): {
  docs: Map<string, LiveDoc>;
  mark?: ReadMark;
} {
  const docs = new Map<string, LiveDoc>();
  for (const tie of Object.values(readLocalOverrides(seasonId))) {
    const doc = isOldCopy(tie) && parseLiveDoc(tie);
    if (doc) docs.set(doc.id, doc);
  }
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(getDocKey(seasonId, ''))) continue;
      const doc = parseLiveDoc(JSON.parse(localStorage.getItem(key) ?? 'null'));
      if (doc) docs.set(doc.id, doc);
    }
    const mark = ReadMarkSchema.safeParse(
      JSON.parse(localStorage.getItem(getMarkKey(seasonId)) ?? 'null'),
    );
    return { docs, mark: mark.data };
  } catch {
    // Without the mark the app reads all matches again
    return { docs };
  }
}

export function removeLiveDocs(seasonId: string, tieIds: string[]): void {
  try {
    for (const id of tieIds) localStorage.removeItem(getDocKey(seasonId, id));
  } catch {
    // Ignore storage access failures
  }
}

export function clearLiveCopy(seasonId: string): void {
  try {
    localStorage.removeItem(getMarkKey(seasonId));
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(getDocKey(seasonId, ''))) localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage access failures
  }
}

/** `false` when the browser cannot store the copy. Then there is no copy at all. */
export function storeLiveDoc(seasonId: string, doc: LiveDoc): boolean {
  try {
    localStorage.setItem(getDocKey(seasonId, doc.id), JSON.stringify(doc));
    return true;
  } catch {
    // Half a copy looks complete later. And the entries need the space more.
    clearLiveCopy(seasonId);
    return false;
  }
}

export function storeReadMark(seasonId: string, mark: ReadMark): void {
  try {
    localStorage.setItem(getMarkKey(seasonId), JSON.stringify(mark));
  } catch {
    clearLiveCopy(seasonId);
  }
}
