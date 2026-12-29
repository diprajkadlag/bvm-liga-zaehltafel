/** Writes the entries of a captain into the database. */
import type { DocumentReference } from 'firebase/firestore';
import { attachCaptainProofToBatch } from './firestoreAuthProof';
import { stripUndefined, type FirestoreClient } from './firestoreClient';
import {
  isNewer,
  parseLiveDoc,
  toDocument,
  toMs,
  withEntries,
  type LiveDoc,
  type WaitingEntry,
} from './liveDoc';

/**
 * Writes the entries of one match and gives back the match as it is in the
 * database then. The transaction reads the match first, and it starts again when
 * another phone was faster. So no entry of another phone gets lost. Entries that
 * are there already change nothing, so a second attempt is always possible.
 */
export function writeEntries(
  { db, fs }: FirestoreClient,
  seasonId: string,
  entries: WaitingEntry[],
  pinToken: string,
): Promise<LiveDoc | undefined> {
  const { id: tieId, season } = entries[0]!.match;
  const tieRef = fs.doc(db, 'seasons', seasonId, 'ties', tieId);
  const guestRef = fs.doc(db, 'seasons', seasonId, 'guestLineups', tieId);
  const tokenRef = fs.doc(db, 'private_guest_tokens', `${seasonId}__${tieId}`);

  return fs.runTransaction(db, async (transaction) => {
    const saved = parseLiveDoc((await transaction.get(tieRef)).data());
    const news = entries.filter((entry) => isNewer(entry, saved));
    if (news.length === 0) return saved;

    const link = news.find((entry) => entry.field === 'guestLink');
    const clearing = news.find((entry) => entry.field === 'guestLineup');
    const guestTime =
      clearing &&
      toMs((await transaction.get(guestRef)).get('updatedAt') as string);

    const write = (ref: DocumentReference, data: Record<string, unknown>) => {
      const authNonce = attachCaptainProofToBatch(
        fs,
        db,
        transaction,
        ref.path,
        pinToken,
      );
      transaction.set(ref, { ...data, authNonce });
    };
    const next = withEntries(saved, news);
    write(tieRef, {
      ...stripUndefined(toDocument(next)),
      savedAt: fs.serverTimestamp(),
    });
    if (link) {
      write(tokenRef, {
        token: link.value,
        active: link.value !== null,
        updatedAt: link.changedAt,
      });
    }
    // A line-up that the opponent sent after it stays
    if (clearing && guestTime! < toMs(clearing.changedAt)) {
      write(guestRef, {
        tieId,
        season,
        lineup: {},
        updatedAt: clearing.changedAt,
      });
    }
    return next;
  });
}
