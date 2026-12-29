import type { DocumentReference, Firestore } from 'firebase/firestore';

type FirestoreModule = typeof import('firebase/firestore');

const CAPTAIN_GUEST_TOKEN_PREFIX = 'bvm_zaehl_captain_guest_token_';

/**
 * Generates a cryptographically random 24-character nonce used to bind a single
 * atomic Firestore writeBatch proof inside a non-readable collection.
 */
export function generateWriteNonce(): string {
  const bytes = new Uint8Array(12);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Adds a write-only Captain auth proof document (`private_auth/{nonce}`) into
 * the given atomic Firestore `writeBatch` or transaction. Because `private_auth`
 * has `allow read: if false`, `pinToken` is NEVER stored on publicly readable docs.
 */
export function attachCaptainProofToBatch(
  fs: FirestoreModule,
  db: Firestore,
  batch: { set(ref: DocumentReference, data: Record<string, string>): unknown },
  targetPath: string,
  pinToken: string,
  nowIso: string = new Date().toISOString(),
): string {
  const nonce = generateWriteNonce();
  const proofRef = fs.doc(db, 'private_auth', nonce);
  batch.set(proofRef, {
    pinToken,
    targetPath,
    ts: nowIso,
  });
  return nonce;
}

/**
 * Local Captain-device cache for active opponent guest-invite tokens so the
 * Captain can re-copy/share the invite link without storing `guestLineupToken`
 * on publicly readable Firestore `ties` documents.
 */
export function getCaptainGuestTokenKey(
  seasonId: string,
  tieId: string,
): string {
  return `${CAPTAIN_GUEST_TOKEN_PREFIX}${seasonId}_${tieId}`;
}

export function readCaptainGuestToken(
  seasonId: string,
  tieId: string,
): string | null {
  try {
    const val = localStorage.getItem(getCaptainGuestTokenKey(seasonId, tieId));
    return val && val.trim().length >= 8 ? val.trim() : null;
  } catch {
    return null;
  }
}

export function writeCaptainGuestToken(
  seasonId: string,
  tieId: string,
  token: string | null,
): void {
  try {
    const key = getCaptainGuestTokenKey(seasonId, tieId);
    if (token && token.trim().length >= 8) {
      localStorage.setItem(key, token.trim());
    } else {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage failures in restricted browsing contexts
  }
}
