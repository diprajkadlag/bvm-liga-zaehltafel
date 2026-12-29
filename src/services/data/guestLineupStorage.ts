/** The line-up of the opponent on this device. */
import { GuestLineupSchema } from '../../domain/schemas';
import type { DisciplineCode, GuestLineup } from '../../types/domain';

function getGuestLineupStoragePrefix(seasonId: string): string {
  return `bvm_zaehl_guest_lineup_${seasonId}_`;
}

export function getGuestLineupStorageKey(
  seasonId: string,
  tieId: string,
): string {
  return `${getGuestLineupStoragePrefix(seasonId)}${tieId}`;
}

/** `null` when the data is not a line-up. */
export function parseGuestLineup(raw: unknown): GuestLineup | null {
  const valid = GuestLineupSchema.safeParse(raw);
  if (!valid.success) return null;
  return {
    ...valid.data,
    lineup: valid.data.lineup as Partial<Record<DisciplineCode, string[]>>,
  };
}

export function readLocalGuestLineup(
  seasonId: string,
  tieId: string,
): GuestLineup | null {
  try {
    const raw = localStorage.getItem(getGuestLineupStorageKey(seasonId, tieId));
    return parseGuestLineup(JSON.parse(raw ?? 'null'));
  } catch {
    return null;
  }
}

export function writeLocalGuestLineup(
  seasonId: string,
  lineup: GuestLineup,
): void {
  try {
    localStorage.setItem(
      getGuestLineupStorageKey(seasonId, lineup.tieId),
      JSON.stringify(lineup),
    );
  } catch {
    // Ignore quota / private mode failures
  }
}

export function removeLocalGuestLineup(seasonId: string, tieId: string): void {
  try {
    localStorage.removeItem(getGuestLineupStorageKey(seasonId, tieId));
  } catch {
    // Ignore storage access failures
  }
}
