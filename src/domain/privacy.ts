import type { PlayerNameMode } from '../types/domain';

/**
 * Formats a player's name according to the club privacy setting.
 * - 'full':             "Lukas Weber" -> "Lukas Weber"
 * - 'firstNameInitial': "Lukas Weber" -> "L. Weber"
 *                       "Jan-Niklas Meyer" -> "J. Meyer"
 *                       "Müller" -> "Müller"
 *                       "" -> "Offen"
 */
export function formatPlayerName(
  fullName: string,
  mode: PlayerNameMode,
): string {
  const cleaned = fullName.trim().replace(/\s+/g, ' ');
  if (!cleaned) {
    return 'Offen';
  }
  if (mode === 'full') {
    return cleaned;
  }

  const parts = cleaned.split(' ');
  if (parts.length === 1) {
    return cleaned;
  }

  const first = parts[0]!;
  const initial = Array.from(first)[0]?.toLocaleUpperCase('de-DE') ?? '';
  const rest = parts.slice(1).join(' ');
  return `${initial}. ${rest}`;
}

/**
 * Formats a singles or doubles player list into a display string.
 * Joins non-empty names with " / ", returning `emptyText` if none are filled.
 */
export function formatPlayerPair(
  players: string[],
  mode: PlayerNameMode,
  emptyText = 'Offen',
): string {
  const filled = players
    .map((p) => p.trim())
    .filter((p) => p.length > 0)
    .map((p) => formatPlayerName(p, mode));

  if (filled.length === 0) {
    return emptyText;
  }
  return filled.join(' / ');
}
