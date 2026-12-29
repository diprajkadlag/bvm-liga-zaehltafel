import type { GuestLineup, Tie } from '../../types/domain';
import {
  generateWriteNonce,
  writeCaptainGuestToken,
} from './firestoreAuthProof';
import {
  getFirebaseEnvConfig,
  getFirestoreClient,
  isRefusedByRules,
  stripUndefined,
  withTimeout,
} from './firestoreClient';
import {
  getGuestLineupStorageKey,
  parseGuestLineup,
  readLocalGuestLineup,
  removeLocalGuestLineup,
  writeLocalGuestLineup,
} from './guestLineupStorage';
import { parseLiveDoc, toMs } from './liveDoc';
import { getOpenSeason } from './liveSeason';

const FIRESTORE_GUEST_TIMEOUT_MS = 5000;

function hasAnyGuestName(lineup: GuestLineup['lineup']): boolean {
  return Object.values(lineup).some(
    (arr) => Array.isArray(arr) && arr.some((s) => s.trim().length > 0),
  );
}

export function subscribeGuestLineup(
  seasonId: string,
  tieId: string,
  onUpdate: (lineup: GuestLineup | null) => void,
): () => void {
  let active = true;
  let unsubFirestore: (() => void) | null = null;
  const storageKey = getGuestLineupStorageKey(seasonId, tieId);

  // Emit locally cached lineup immediately
  onUpdate(readLocalGuestLineup(seasonId, tieId));

  const handleStorage = (e: StorageEvent) => {
    if (!active || e.key !== storageKey) return;
    onUpdate(readLocalGuestLineup(seasonId, tieId));
  };
  window.addEventListener('storage', handleStorage);

  const config = getFirebaseEnvConfig();
  if (config) {
    void getFirestoreClient(config)
      .then(({ db, fs }) => {
        if (!active) return;
        unsubFirestore = fs.onSnapshot(
          fs.doc(db, 'seasons', seasonId, 'guestLineups', tieId),
          { includeMetadataChanges: true },
          (snap) => {
            if (!active) return;
            if (!snap.exists() && snap.metadata.fromCache) {
              onUpdate(readLocalGuestLineup(seasonId, tieId));
              return;
            }
            const lineup = parseGuestLineup(snap.data());
            if (snap.exists() && !lineup) return;
            if (lineup && hasAnyGuestName(lineup.lineup)) {
              writeLocalGuestLineup(seasonId, lineup);
              onUpdate(lineup);
            } else {
              removeLocalGuestLineup(seasonId, tieId);
              onUpdate(null);
            }
          },
          () => {
            // Keep local cache gracefully if offline or rules pending
          },
        );
      })
      .catch(() => {
        // Ignore cloud init failure and stay on local cache
      });
  }

  return () => {
    active = false;
    unsubFirestore?.();
    window.removeEventListener('storage', handleStorage);
  };
}

/**
 * Opens the link for the opponent, or closes it with `null`. `false` means that
 * the database does not have it yet. It goes out as soon as this is possible.
 */
export async function publishGuestLineupToken(
  seasonId: string,
  tieId: string,
  token: string | null,
): Promise<boolean> {
  if (!getFirebaseEnvConfig()) {
    writeCaptainGuestToken(seasonId, tieId, token);
    return true;
  }
  // `LiveSeason` forgets the code of a closed link after the database has closed it
  if (token) writeCaptainGuestToken(seasonId, tieId, token);
  const season = getOpenSeason(seasonId);
  return (await season?.saveForGuest(tieId, 'guestLink', token)) ?? false;
}

export async function submitGuestLineup(
  seasonId: string,
  payload: GuestLineup,
): Promise<{
  ok: boolean;
  source: 'live' | 'local' | 'error';
  error?: string;
}> {
  const refuse = (error: string) =>
    ({ ok: false, source: 'error', error }) as const;
  const valid = parseGuestLineup(payload);
  if (!valid) return refuse('Aufstellung konnte nicht geprüft werden.');

  const { guestToken, ...lineup } = valid;
  const config = getFirebaseEnvConfig();
  if (!config) {
    writeLocalGuestLineup(seasonId, lineup);
    return { ok: true, source: 'local' };
  }

  const { tieId } = lineup;
  let isTooLate = false;
  const send = async () => {
    const { db, fs } = await getFirestoreClient(config);
    const tieRef = fs.doc(db, 'seasons', seasonId, 'ties', tieId);
    return fs.runTransaction(db, async (transaction) => {
      // Firebase tries again in the background, also after our message "not sent"
      if (isTooLate) throw new Error('Too late');
      // The clock of this phone can be wrong. The new line-up is newer than the
      // names that the captain entered before.
      const match = parseLiveDoc((await transaction.get(tieRef)).data());
      const namesTime = (match?.disciplines ?? []).map((d) =>
        toMs(d.updatedAt),
      );
      const time = Math.max(Date.now(), ...namesTime.map((ms) => ms + 1));
      const updatedAt = new Date(time).toISOString();

      const guestNonce = generateWriteNonce();
      transaction.set(fs.doc(db, 'private_guest_proofs', guestNonce), {
        guestToken: guestToken?.trim() ?? '',
        tokenKey: `${seasonId}__${tieId}`,
        ts: updatedAt,
      });
      transaction.set(
        fs.doc(db, 'seasons', seasonId, 'guestLineups', tieId),
        stripUndefined({ ...lineup, updatedAt, guestNonce }),
      );
      return { ...lineup, updatedAt };
    });
  };
  try {
    writeLocalGuestLineup(
      seasonId,
      await withTimeout(send(), FIRESTORE_GUEST_TIMEOUT_MS),
    );
    return { ok: true, source: 'live' };
  } catch (err) {
    isTooLate = true;
    return refuse(
      isRefusedByRules(err)
        ? 'Dieser Gegner-Link ist nicht mehr aktiv oder gesperrt.'
        : 'Noch nicht gesendet: keine Verbindung. Bitte gleich noch einmal auf „Aufstellung absenden“ tippen.',
    );
  }
}

export async function clearGuestLineup(
  seasonId: string,
  tie: Pick<Tie, 'id'>,
): Promise<void> {
  // First the entry: it must be newer than the line-up on this device
  const saved = getOpenSeason(seasonId)?.saveForGuest(
    tie.id,
    'guestLineup',
    null,
  );
  removeLocalGuestLineup(seasonId, tie.id);
  await saved;
}
