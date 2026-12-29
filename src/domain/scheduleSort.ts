import type { Tie } from '../types/domain';

export type ScheduleStatusFilter = 'all' | 'upcoming' | 'completed';

function compareAsc(a: Tie, b: Tie): number {
  const diff =
    new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime();
  if (diff !== 0) return diff;
  return a.teamId.localeCompare(b.teamId);
}

function compareDesc(a: Tie, b: Tie): number {
  const diff =
    new Date(b.scheduledAt).getTime() - new Date(a.scheduledAt).getTime();
  if (diff !== 0) return diff;
  return a.teamId.localeCompare(b.teamId);
}

/**
 * Clean chronological sorting for the Spielplan view:
 * - `completed` (`Beendet`): newest completed match first (descending: Dec -> Nov -> Sep).
 * - All other filters (`Alle`, `Heim`, `Auswärts`, `Anstehend`): pure chronological ascending
 *   (Sep -> Nov -> Dez -> Jan -> Feb -> Mär).
 */
export function sortScheduleTies(
  ties: Tie[],
  status: ScheduleStatusFilter,
): Tie[] {
  const copy = [...ties];
  return status === 'completed'
    ? copy.sort(compareDesc)
    : copy.sort(compareAsc);
}
