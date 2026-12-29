/**
 * From the PIN to the captain token.
 *
 *   PIN  ->  many rounds of PBKDF2  ->  token  ->  SHA-256  ->  hash
 *
 * The hash is public: it stands in `public/data/club-config.json` and in
 * `firestore.rules`. The token never leaves the phone except as the proof of a
 * write, and the rules compare its SHA-256 with the public hash. Nobody can
 * calculate the token from the hash. A person can only guess PINs, and each
 * guess costs all rounds.
 *
 * `scripts/hash-pin.mjs` uses this file too. Node needs the ending `.ts` here.
 */
import { pbkdf2Sha256Hex, sha256Hex } from '../../utils/sha256.ts';

export const CAPTAIN_TOKEN_ROUNDS = 600_000;

/** Small letters without spaces and hyphens: "HK7W 93MP" is "hk7w-93mp". */
export function normalizeCaptainCode(input: string): string {
  return input
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\p{Pd}]+/gu, '');
}

export function deriveCaptainToken(
  code: string,
  salt: string,
  rounds: number,
): Promise<string> {
  return pbkdf2Sha256Hex(normalizeCaptainCode(code), salt, rounds);
}

export function hashCaptainToken(token: string): string {
  return sha256Hex(token);
}
