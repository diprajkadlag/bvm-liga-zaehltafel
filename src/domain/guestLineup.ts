import type {
  DisciplineCode,
  DisciplineMatch,
  GuestLineup,
} from '../types/domain';

const TOKEN_ALPHABET =
  'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';

/**
 * Generates a clean 12-character alphanumeric share token for opponent lineup submission.
 */
export function generateGuestLineupToken(): string {
  const bytes = new Uint8Array(12);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => TOKEN_ALPHABET[b % TOKEN_ALPHABET.length]).join(
    '',
  );
}

function resolveOriginBase(baseHref?: string): string {
  if (baseHref) {
    return baseHref.split('#')[0] ?? baseHref;
  }
  if (typeof window !== 'undefined') {
    return `${window.location.origin}${window.location.pathname}`;
  }
  return 'https://diprajkadlag.github.io/bvm-liga/';
}

/**
 * Builds a clean public spectator URL for live match scores.
 * Strictly excludes any `guestLineup` token so spectators never get edit access.
 */
export function buildPublicLiveMatchUrl(
  tieId: string,
  seasonId: string,
  baseHref?: string,
): string {
  const base = resolveOriginBase(baseHref);
  const params = new URLSearchParams();
  params.set('season', seasonId);
  return `${base}#/match/${tieId}?${params.toString()}`;
}

/**
 * Builds the opponent-only lineup submission link for sharing via WhatsApp / Email.
 */
export function buildGuestLineupUrl(
  tieId: string,
  seasonId: string,
  token: string,
  baseHref?: string,
): string {
  const base = resolveOriginBase(baseHref);
  const params = new URLSearchParams();
  params.set('season', seasonId);
  params.set('guestLineup', token);
  return `${base}#/match/${tieId}?${params.toString()}`;
}

export function buildWhatsAppShareUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

/**
 * Merges an opponent's submitted GuestLineup onto the opponent player slots ONLY.
 * Never modifies sets, outcome, court, note, or the BVM team's players.
 */
export function mergeGuestLineupIntoDisciplines(
  disciplines: DisciplineMatch[],
  guestLineup: GuestLineup | null,
  isHomeBvm: boolean,
  tieStatus?: string,
): {
  disciplines: DisciplineMatch[];
  opponentSlotsFromGuest: Set<DisciplineCode>;
} {
  const opponentSlotsFromGuest = new Set<DisciplineCode>();
  if (
    !guestLineup ||
    tieStatus === 'completed' ||
    tieStatus === 'cancelled'
  ) {
    return { disciplines, opponentSlotsFromGuest };
  }

  const guestTime = new Date(guestLineup.updatedAt).getTime();
  const oppKey = isHomeBvm ? 'awayPlayers' : 'homePlayers';

  const merged = disciplines.map((d) => {
    const incoming = guestLineup.lineup[d.code];
    if (!Array.isArray(incoming)) return d;

    const cleaned = incoming.map((n) => n.trim());
    const hasIncomingName = cleaned.some((n) => n.length > 0);
    if (!hasIncomingName) return d;

    const currentOpp = d[oppKey];
    const currentAllBlank = currentOpp.every((n) => !n.trim());
    const discTime = d.updatedAt ? new Date(d.updatedAt).getTime() : 0;
    const captainEditedAfterGuest = discTime > 0 && discTime > guestTime;

    if (!captainEditedAfterGuest && (currentAllBlank || guestTime >= discTime)) {
      opponentSlotsFromGuest.add(d.code);
      const slotCount = currentOpp.length || cleaned.length;
      const padded = Array.from(
        { length: slotCount },
        (_, idx) => cleaned[idx] ?? '',
      );
      return {
        ...d,
        [oppKey]: padded,
      };
    }

    return d;
  });

  return { disciplines: merged, opponentSlotsFromGuest };
}

/**
 * Counts how many disciplines each BVM player is nominated for (supports 6 or 8 matches).
 */
export function countPlayerNominations(
  disciplines: DisciplineMatch[],
  isHomeBvm: boolean,
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const d of disciplines) {
    const players = isHomeBvm ? d.homePlayers : d.awayPlayers;
    for (const raw of players) {
      const name = raw.trim();
      if (!name) continue;
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }
  return counts;
}

/**
 * Returns unique non-empty opponent names already entered across the tie's
 * disciplines so captains and opponents can reuse names with a single tap.
 */
export function collectEnteredOpponentNames(
  disciplines: DisciplineMatch[],
  isHomeBvm: boolean,
): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const d of disciplines) {
    const players = isHomeBvm ? d.awayPlayers : d.homePlayers;
    for (const raw of players) {
      const name = raw.trim();
      if (!name || seen.has(name)) continue;
      seen.add(name);
      names.push(name);
    }
  }
  return names;
}
