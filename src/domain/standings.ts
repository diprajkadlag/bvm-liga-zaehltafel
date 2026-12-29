import type { TeamStandings } from '../types/domain';

export function getTeamStandingRank(
  standings: TeamStandings[],
  teamId: string,
): number | null {
  const table = standings.find((s) => s.teamId === teamId);
  if (!table || table.rows.length === 0) return null;
  const target = table.rows.find((r) => r.isBvm);
  return target ? target.rank : null;
}
