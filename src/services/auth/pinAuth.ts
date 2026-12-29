import type { ClubConfig } from '../../types/domain';
import {
  deriveCaptainToken,
  hashCaptainToken,
  normalizeCaptainCode,
} from './captainCode';

const SESSION_KEY = 'bvm_zaehl_captain_session_v2';
const DEVICE_TOKEN_KEY = 'bvm_zaehl_captain_device_v2';
/** Older versions stored a token that is public. It must not open anything. */
const OLD_KEYS = ['bvm_zaehl_captain_session_v1', 'bvm_zaehl_captain_device_v1'];

/** The app sends saved entries that wait on the phone after this event. */
export const CAPTAIN_UNLOCKED_EVENT = 'bvm-liga:captain-unlocked';

/**
 * Constant-time hex comparison to avoid trivial timing leaks.
 */
function safeEqualHex(a: string, b: string): boolean {
  const na = a.toLowerCase();
  const nb = b.toLowerCase();
  if (na.length !== nb.length) return false;
  let diff = 0;
  for (let i = 0; i < na.length; i++) {
    diff |= na.charCodeAt(i) ^ nb.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Checks the PIN and returns the captain token for the Firestore rules.
 * See `captainCode.ts`: the public settings hold only the hash of this token.
 */
export async function verifyCaptainPinWithToken(
  pin: string,
  config: ClubConfig,
  teamId?: string,
): Promise<string | null> {
  const { salt, iterations, defaultPinHash, teamPinHashes } = config.pinAuth;
  if (!iterations || !normalizeCaptainCode(pin)) return null;
  const token = await deriveCaptainToken(pin, salt, iterations);
  const hash = hashCaptainToken(token);
  const teamHash = teamId ? teamPinHashes?.[teamId] : undefined;
  if (teamHash && safeEqualHex(hash, teamHash)) return token;
  return safeEqualHex(hash, defaultPinHash) ? token : null;
}

export async function verifyCaptainPin(
  pin: string,
  config: ClubConfig,
  teamId?: string,
): Promise<boolean> {
  return (await verifyCaptainPinWithToken(pin, config, teamId)) !== null;
}

function isValidHexHash(value: string | null): value is string {
  return Boolean(value && /^[a-f0-9]{64}$/i.test(value));
}

function readStoredTokenFrom(storage: Storage): string | null {
  try {
    const raw = storage.getItem(SESSION_KEY) ?? storage.getItem(DEVICE_TOKEN_KEY);
    return isValidHexHash(raw) ? raw.toLowerCase() : null;
  } catch {
    return null;
  }
}

export function getStoredCaptainPinToken(): string | null {
  try {
    const fromSession =
      typeof sessionStorage !== 'undefined'
        ? readStoredTokenFrom(sessionStorage)
        : null;
    if (fromSession) return fromSession;
    return typeof localStorage !== 'undefined'
      ? readStoredTokenFrom(localStorage)
      : null;
  } catch {
    return null;
  }
}

export function hasStoredCaptainPinToken(): boolean {
  return Boolean(getStoredCaptainPinToken());
}

export function isCaptainSessionUnlocked(): boolean {
  return hasStoredCaptainPinToken();
}

export function isTokenValidForConfig(
  token: string,
  config: ClubConfig,
): boolean {
  if (!isValidHexHash(token)) return false;
  const hash = hashCaptainToken(token);
  if (safeEqualHex(hash, config.pinAuth.defaultPinHash)) return true;
  const teamHashes = Object.values(config.pinAuth.teamPinHashes ?? {});
  return teamHashes.some((h) => safeEqualHex(hash, h));
}

export function setCaptainSessionUnlocked(
  unlocked: boolean,
  options?: { rememberDevice?: boolean; pinToken?: string },
): void {
  try {
    for (const key of OLD_KEYS) {
      sessionStorage.removeItem(key);
      localStorage.removeItem(key);
    }
    if (unlocked && isValidHexHash(options?.pinToken ?? null)) {
      const value = options!.pinToken!.toLowerCase();
      sessionStorage.setItem(SESSION_KEY, value);
      if (options?.rememberDevice) {
        localStorage.setItem(DEVICE_TOKEN_KEY, value);
      } else {
        localStorage.removeItem(DEVICE_TOKEN_KEY);
      }
      window.dispatchEvent(new Event(CAPTAIN_UNLOCKED_EVENT));
    } else {
      sessionStorage.removeItem(SESSION_KEY);
      localStorage.removeItem(DEVICE_TOKEN_KEY);
    }
  } catch {
    // Ignore storage errors in restricted browsing contexts
  }
}
