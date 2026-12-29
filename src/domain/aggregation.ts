import {
  getDisciplineOrderForTie,
  type TeamRecord,
  type Tie,
  type TieSummary,
} from '../types/domain';
import { evaluateDiscipline } from './scoring';

/**
 * Purely aggregates a tie's disciplines (8-match standard or 6-match Mini,
 * whole-tie walkover, or official total) into Spiele, Sätze, Bälle,
 * Tabellenpunkte, and winner/draw outcome.
 */
export function summarizeTie(tie: Tie): TieSummary {
  const order = getDisciplineOrderForTie(tie);
  const totalMatches = order.length;

  // A cancelled match has no result and never counts, even when somebody
  // entered players or sets before the cancellation.
  if (tie.status === 'cancelled') {
    return {
      homeMatches: 0,
      awayMatches: 0,
      homeSets: 0,
      awaySets: 0,
      homePoints: 0,
      awayPoints: 0,
      decidedDisciplines: 0,
      liveDisciplines: 0,
      winner: 'pending',
      bvmOutcome: 'pending',
      leaguePoints: { home: 0, away: 0 },
      usesHeadlineFallback: false,
    };
  }

  // Whole-tie walkover (Nichtantritt -> official 8:0/16:0/336:0 or 6:0/12:0/252:0)
  if (tie.tieWalkover === 'home_walkover_win') {
    return {
      homeMatches: totalMatches,
      awayMatches: 0,
      homeSets: totalMatches * 2,
      awaySets: 0,
      homePoints: totalMatches * 42,
      awayPoints: 0,
      decidedDisciplines: totalMatches,
      liveDisciplines: 0,
      winner: 'home',
      bvmOutcome: tie.isHome ? 'win' : 'loss',
      leaguePoints: { home: 2, away: 0 },
      usesHeadlineFallback: false,
    };
  }

  if (tie.tieWalkover === 'away_walkover_win') {
    return {
      homeMatches: 0,
      awayMatches: totalMatches,
      homeSets: 0,
      awaySets: totalMatches * 2,
      homePoints: 0,
      awayPoints: totalMatches * 42,
      decidedDisciplines: totalMatches,
      liveDisciplines: 0,
      winner: 'away',
      bvmOutcome: tie.isHome ? 'loss' : 'win',
      leaguePoints: { home: 0, away: 2 },
      usesHeadlineFallback: false,
    };
  }

  let homeMatches = 0;
  let awayMatches = 0;
  let homeSets = 0;
  let awaySets = 0;
  let homePoints = 0;
  let awayPoints = 0;
  let decidedDisciplines = 0;
  let liveDisciplines = 0;

  // Iterate in canonical order (safely handles partial arrays)
  for (const code of order) {
    const match = tie.disciplines.find((d) => d.code === code);
    if (!match) continue;
    const ev = evaluateDiscipline(match);
    homeMatches += ev.matchPoints[0];
    awayMatches += ev.matchPoints[1];
    homeSets += ev.setsWon[0];
    awaySets += ev.setsWon[1];
    homePoints += ev.points[0];
    awayPoints += ev.points[1];
    if (ev.isDecided) decidedDisciplines++;
    if (ev.isLive) liveDisciplines++;
  }

  // The official total counts when the scorecard gives another one: single
  // results are missing, or the association changed the rating afterwards.
  const official =
    tie.status === 'completed' ? tie.officialHeadlineScore : undefined;
  const usesHeadlineFallback =
    official !== undefined &&
    (decidedDisciplines === 0 ||
      official.home !== homeMatches ||
      official.away !== awayMatches);
  if (usesHeadlineFallback) {
    homeMatches = official.home;
    awayMatches = official.away;
  }

  // "Beendet" without a single result is no 0:0 draw: the result is just missing
  const isFinal =
    usesHeadlineFallback ||
    (decidedDisciplines > 0 &&
      (tie.status === 'completed' || decidedDisciplines === totalMatches));

  if (!isFinal) {
    return {
      homeMatches,
      awayMatches,
      homeSets,
      awaySets,
      homePoints,
      awayPoints,
      decidedDisciplines,
      liveDisciplines,
      winner: 'pending',
      bvmOutcome: 'pending',
      leaguePoints: { home: 0, away: 0 },
      usesHeadlineFallback: false,
    };
  }

  // Strictly compare match points (handles 4:4 draw, 4:3 win with 1 double w.o., 3:3 draw with 2 double w.o.)
  const winner: 'home' | 'away' | 'draw' =
    homeMatches > awayMatches
      ? 'home'
      : awayMatches > homeMatches
        ? 'away'
        : 'draw';

  const bvmOutcome: 'win' | 'draw' | 'loss' =
    winner === 'draw'
      ? 'draw'
      : (winner === 'home' && tie.isHome) ||
          (winner === 'away' && !tie.isHome)
        ? 'win'
        : 'loss';

  const leaguePoints =
    winner === 'home'
      ? { home: 2, away: 0 }
      : winner === 'away'
        ? { home: 0, away: 2 }
        : { home: 1, away: 1 };

  return {
    homeMatches,
    awayMatches,
    homeSets,
    awaySets,
    homePoints,
    awayPoints,
    decidedDisciplines,
    liveDisciplines,
    winner,
    bvmOutcome,
    leaguePoints,
    usesHeadlineFallback,
  };
}

/**
 * Computes a team's season W-D-L record and cumulative match/set/ball totals
 * across all completed (or fully decided) ties.
 */
export function computeTeamRecord(teamId: string, ties: Tie[]): TeamRecord {
  const record: TeamRecord = {
    teamId,
    played: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    leaguePointsFor: 0,
    leaguePointsAgainst: 0,
    matchesFor: 0,
    matchesAgainst: 0,
    setsFor: 0,
    setsAgainst: 0,
    pointsFor: 0,
    pointsAgainst: 0,
  };

  for (const tie of ties) {
    if (tie.teamId !== teamId) continue;
    const summary = summarizeTie(tie);
    if (summary.bvmOutcome === 'pending') continue;

    record.played++;
    if (summary.bvmOutcome === 'win') record.wins++;
    else if (summary.bvmOutcome === 'draw') record.draws++;
    else record.losses++;

    if (tie.isHome) {
      record.leaguePointsFor += summary.leaguePoints.home;
      record.leaguePointsAgainst += summary.leaguePoints.away;
      record.matchesFor += summary.homeMatches;
      record.matchesAgainst += summary.awayMatches;
      record.setsFor += summary.homeSets;
      record.setsAgainst += summary.awaySets;
      record.pointsFor += summary.homePoints;
      record.pointsAgainst += summary.awayPoints;
    } else {
      record.leaguePointsFor += summary.leaguePoints.away;
      record.leaguePointsAgainst += summary.leaguePoints.home;
      record.matchesFor += summary.awayMatches;
      record.matchesAgainst += summary.homeMatches;
      record.setsFor += summary.awaySets;
      record.setsAgainst += summary.homeSets;
      record.pointsFor += summary.awayPoints;
      record.pointsAgainst += summary.homePoints;
    }
  }

  return record;
}

/**
 * Returns the headline score oriented either as Home : Away.
 */
export function formatTieScore(summary: TieSummary): string {
  return `${summary.homeMatches} : ${summary.awayMatches}`;
}
