import { evaluateDiscipline, getWinnerFromSets } from '../domain/scoring';
import type { DisciplineCode, DisciplineMatch, Tie } from '../types/domain';

export type PlayerStatCategory = 'overall' | 'singles' | 'doubles' | 'mixed';
export type PlayerStatSort = 'winRate' | 'wins' | 'played';

export interface PlayerStatRow {
  playerName: string;
  played: number;
  wins: number;
  losses: number;
  winRate: number;
  walkoverWins: number;
  walkoverLosses: number;
  walkoverCount: number;
  setsFor: number;
  setsAgainst: number;
  setDiff: number;
  pointsFor: number;
  pointsAgainst: number;
  pointDiff: number;
  teams: string[];
}

export interface PlayerRecordSummary {
  wins: number;
  losses: number;
  played: number;
  winRate: number;
}

function getCategoryForDiscipline(
  code: DisciplineCode,
): Exclude<PlayerStatCategory, 'overall'> {
  if (code === 'GD') return 'mixed';
  if (
    code === '1HE' ||
    code === '2HE' ||
    code === '3HE' ||
    code === 'DE' ||
    code === '1E' ||
    code === '2E' ||
    code === '3E' ||
    code === '4E'
  ) {
    return 'singles';
  }
  return 'doubles';
}

function isWalkover(outcome: DisciplineMatch['outcome']): boolean {
  return (
    outcome === 'home_walkover_win' ||
    outcome === 'away_walkover_win' ||
    outcome === 'double_walkover'
  );
}

function resolveBvmOutcome(
  discipline: DisciplineMatch,
  isHomeBvm: boolean,
): 'win' | 'loss' | null {
  if (
    discipline.outcome === 'pending' ||
    discipline.outcome === 'live' ||
    discipline.outcome === 'double_walkover'
  ) {
    return null;
  }

  let homeWon: boolean | null = null;
  if (
    discipline.outcome === 'home_walkover_win' ||
    discipline.outcome === 'away_retired'
  ) {
    homeWon = true;
  } else if (
    discipline.outcome === 'away_walkover_win' ||
    discipline.outcome === 'home_retired'
  ) {
    homeWon = false;
  } else if (discipline.outcome === 'completed') {
    const w = getWinnerFromSets(discipline.sets);
    if (w === 'home') homeWon = true;
    else if (w === 'away') homeWon = false;
  }

  if (homeWon === null) return null;
  return homeWon === isHomeBvm ? 'win' : 'loss';
}

export function computePlayerStats(
  ties: Tie[],
  options: {
    teamId?: string | 'all';
    category?: PlayerStatCategory;
    sortBy?: PlayerStatSort;
  } = {},
): PlayerStatRow[] {
  const { teamId = 'all', category = 'overall', sortBy = 'winRate' } = options;

  type MutableAcc = Omit<PlayerStatRow, 'winRate' | 'setDiff' | 'pointDiff' | 'walkoverCount' | 'teams'> & {
    teamSet: Set<string>;
  };
  const map = new Map<string, MutableAcc>();

  for (const tie of ties) {
    if (teamId !== 'all' && tie.teamId !== teamId) continue;
    if (tie.tieWalkover) continue;

    for (const d of tie.disciplines) {
      if (category !== 'overall' && getCategoryForDiscipline(d.code) !== category) {
        continue;
      }

      const bvmOutcome = resolveBvmOutcome(d, tie.isHome);
      if (!bvmOutcome) continue;

      const bvmNames = (tie.isHome ? d.homePlayers : d.awayPlayers)
        .map((n) => n.trim())
        .filter(Boolean);
      if (bvmNames.length === 0) continue;

      const walkover = isWalkover(d.outcome);
      const ev = evaluateDiscipline(d);
      const setsFor = tie.isHome ? ev.setsWon[0] : ev.setsWon[1];
      const setsAgainst = tie.isHome ? ev.setsWon[1] : ev.setsWon[0];
      // Exclude artificial 42:0 points so ball diffs stay fair: a walkover, or a
      // player who gave up before the first point
      const isPlayed =
        !walkover && (d.outcome === 'completed' || Math.min(...ev.points) > 0);
      const [homePoints, awayPoints] = isPlayed ? ev.points : [0, 0];
      const ptsFor = tie.isHome ? homePoints : awayPoints;
      const ptsAgainst = tie.isHome ? awayPoints : homePoints;

      const seenInMatch = new Set<string>();
      for (const name of bvmNames) {
        const canonicalKey = name.toLocaleLowerCase('de-DE');
        if (seenInMatch.has(canonicalKey)) continue;
        seenInMatch.add(canonicalKey);

        let acc = map.get(canonicalKey);
        if (!acc) {
          acc = {
            playerName: name,
            played: 0,
            wins: 0,
            losses: 0,
            walkoverWins: 0,
            walkoverLosses: 0,
            setsFor: 0,
            setsAgainst: 0,
            pointsFor: 0,
            pointsAgainst: 0,
            teamSet: new Set<string>(),
          };
          map.set(canonicalKey, acc);
        }

        acc.played += 1;
        acc.teamSet.add(tie.teamId);
        if (bvmOutcome === 'win') {
          acc.wins += 1;
          if (walkover) acc.walkoverWins += 1;
        } else {
          acc.losses += 1;
          if (walkover) acc.walkoverLosses += 1;
        }
        acc.setsFor += setsFor;
        acc.setsAgainst += setsAgainst;
        acc.pointsFor += ptsFor;
        acc.pointsAgainst += ptsAgainst;
      }
    }
  }

  const rows: PlayerStatRow[] = Array.from(map.values()).map((acc) => ({
    playerName: acc.playerName,
    played: acc.played,
    wins: acc.wins,
    losses: acc.losses,
    winRate: acc.played > 0 ? Math.round((acc.wins / acc.played) * 1000) / 10 : 0,
    walkoverWins: acc.walkoverWins,
    walkoverLosses: acc.walkoverLosses,
    walkoverCount: acc.walkoverWins + acc.walkoverLosses,
    setsFor: acc.setsFor,
    setsAgainst: acc.setsAgainst,
    setDiff: acc.setsFor - acc.setsAgainst,
    pointsFor: acc.pointsFor,
    pointsAgainst: acc.pointsAgainst,
    pointDiff: acc.pointsFor - acc.pointsAgainst,
    teams: Array.from(acc.teamSet).sort(),
  }));

  return rows.sort((a, b) => {
    if (sortBy === 'wins') {
      if (b.wins !== a.wins) return b.wins - a.wins;
      if (b.winRate !== a.winRate) return b.winRate - a.winRate;
      if (b.played !== a.played) return b.played - a.played;
    } else if (sortBy === 'played') {
      if (b.played !== a.played) return b.played - a.played;
      if (b.wins !== a.wins) return b.wins - a.wins;
      if (b.winRate !== a.winRate) return b.winRate - a.winRate;
    } else {
      if (b.winRate !== a.winRate) return b.winRate - a.winRate;
      if (b.wins !== a.wins) return b.wins - a.wins;
      if (b.played !== a.played) return b.played - a.played;
    }
    if (b.setDiff !== a.setDiff) return b.setDiff - a.setDiff;
    if (b.pointDiff !== a.pointDiff) return b.pointDiff - a.pointDiff;
    return a.playerName.localeCompare(b.playerName, 'de');
  });
}

export function buildPlayerRecordMap(
  ties: Tie[],
  teamId: string | 'all' = 'all',
): Map<string, PlayerRecordSummary> {
  const rows = computePlayerStats(ties, { teamId, category: 'overall' });
  const result = new Map<string, PlayerRecordSummary>();
  for (const r of rows) {
    result.set(r.playerName, {
      wins: r.wins,
      losses: r.losses,
      played: r.played,
      winRate: r.winRate,
    });
  }
  return result;
}
