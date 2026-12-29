import { describe, expect, it } from 'vitest';
import { computeTeamRecord, summarizeTie } from '../domain/aggregation';
import {
  DISCIPLINE_ORDER,
  MINI_DISCIPLINE_ORDER,
  type DisciplineMatch,
  type Tie,
} from '../types/domain';
import { disciplinesWith, emptyDisciplines, sets } from './helpers/leagueFixtures';

function makeDisciplines(
  winners: Record<string, 'home' | 'away' | 'double_wo'>,
): DisciplineMatch[] {
  return DISCIPLINE_ORDER.map((code) => {
    const target = winners[code] ?? 'home';
    if (target === 'double_wo') {
      return {
        code,
        homePlayers: [],
        awayPlayers: [],
        sets: [],
        outcome: 'double_walkover',
      };
    }
    return {
      code,
      homePlayers: ['H1'],
      awayPlayers: ['A1'],
      sets:
        target === 'home'
          ? [
              { home: 21, away: 15 },
              { home: 21, away: 15 },
            ]
          : [
              { home: 15, away: 21 },
              { home: 15, away: 21 },
            ],
      outcome: 'completed',
    };
  });
}

function makeTie(overrides: Partial<Tie> = {}): Tie {
  return {
    id: 'tie-1',
    season: '2026/27',
    teamId: 'bvm-7',
    category: 'senioren',
    matchday: 1,
    scheduledAt: '2026-10-10T18:00:00+02:00',
    isHome: true,
    homeTeamName: '1. BV Mülheim 7',
    awayTeamName: 'BC Test',
    opponentName: 'BC Test',
    venueId: 'westenergie',
    status: 'completed',
    tieWalkover: null,
    disciplines: makeDisciplines({
      '1HD': 'home',
      '2HD': 'home',
      DD: 'home',
      '1HE': 'home',
      '2HE': 'home',
      '3HE': 'home',
      DE: 'away',
      GD: 'away',
    }),
    revision: 1,
    updatedAt: '2026-10-10T21:00:00+02:00',
    ...overrides,
  };
}

describe('Tie aggregation & team standings', () => {
  it('rolls up a standard 6:2 home win correctly', () => {
    const s = summarizeTie(makeTie());
    expect(s.homeMatches).toBe(6);
    expect(s.awayMatches).toBe(2);
    expect(s.homeSets).toBe(12);
    expect(s.awaySets).toBe(4);
    expect(s.winner).toBe('home');
    expect(s.bvmOutcome).toBe('win');
    expect(s.leaguePoints).toEqual({ home: 2, away: 0 });
  });

  it('scores a 4:4 tie as draw (1:1 league points) even when sets differ', () => {
    const disciplines = makeDisciplines({
      '1HD': 'home',
      '2HD': 'home',
      DD: 'home',
      '1HE': 'home',
      '2HE': 'away',
      '3HE': 'away',
      DE: 'away',
      GD: 'away',
    });
    // Give away side a 2:1 win in GD so sets differ (8+1 = 9 vs 8)
    const gd = disciplines.find((d) => d.code === 'GD')!;
    gd.sets = [
      { home: 21, away: 19 },
      { home: 18, away: 21 },
      { home: 18, away: 21 },
    ];
    const s = summarizeTie(makeTie({ disciplines }));
    expect(s.homeMatches).toBe(4);
    expect(s.awayMatches).toBe(4);
    expect(s.homeSets).toBe(9);
    expect(s.awaySets).toBe(8);
    expect(s.winner).toBe('draw');
    expect(s.bvmOutcome).toBe('draw');
    expect(s.leaguePoints).toEqual({ home: 1, away: 1 });
  });

  it('treats 4:3 as a win when 1 discipline is double_walkover', () => {
    const s = summarizeTie(
      makeTie({
        disciplines: makeDisciplines({
          '1HD': 'home',
          '2HD': 'home',
          DD: 'double_wo',
          '1HE': 'home',
          '2HE': 'home',
          '3HE': 'away',
          DE: 'away',
          GD: 'away',
        }),
      }),
    );
    expect(s.homeMatches).toBe(4);
    expect(s.awayMatches).toBe(3);
    expect(s.decidedDisciplines).toBe(8);
    expect(s.winner).toBe('home');
    expect(s.bvmOutcome).toBe('win');
    expect(s.leaguePoints).toEqual({ home: 2, away: 0 });
  });

  it('rolls up 8:0, 5:3, 4:4 draw, and 0:8 exact Spiele/Sätze/Bälle totals', () => {
    const allHome = summarizeTie(
      makeTie({
        disciplines: makeDisciplines({
          '1HD': 'home',
          '2HD': 'home',
          DD: 'home',
          '1HE': 'home',
          '2HE': 'home',
          '3HE': 'home',
          DE: 'home',
          GD: 'home',
        }),
      }),
    );
    expect(allHome.homeMatches).toBe(8);
    expect(allHome.awayMatches).toBe(0);
    expect(allHome.homeSets).toBe(16);
    expect(allHome.awaySets).toBe(0);
    expect(allHome.homePoints).toBe(336);
    expect(allHome.awayPoints).toBe(240);
    expect(allHome.leaguePoints).toEqual({ home: 2, away: 0 });

    const fiveThree = summarizeTie(
      makeTie({
        disciplines: makeDisciplines({
          '1HD': 'home',
          '2HD': 'home',
          DD: 'home',
          '1HE': 'home',
          '2HE': 'home',
          '3HE': 'away',
          DE: 'away',
          GD: 'away',
        }),
      }),
    );
    expect(fiveThree.homeMatches).toBe(5);
    expect(fiveThree.awayMatches).toBe(3);
    expect(fiveThree.homeSets).toBe(10);
    expect(fiveThree.awaySets).toBe(6);
    expect(fiveThree.homePoints).toBe(5 * 42 + 3 * 30);
    expect(fiveThree.awayPoints).toBe(5 * 30 + 3 * 42);

    const allAway = summarizeTie(
      makeTie({
        disciplines: makeDisciplines({
          '1HD': 'away',
          '2HD': 'away',
          DD: 'away',
          '1HE': 'away',
          '2HE': 'away',
          '3HE': 'away',
          DE: 'away',
          GD: 'away',
        }),
      }),
    );
    expect(allAway.homeMatches).toBe(0);
    expect(allAway.awayMatches).toBe(8);
    expect(allAway.homeSets).toBe(0);
    expect(allAway.awaySets).toBe(16);
    expect(allAway.homePoints).toBe(240);
    expect(allAway.awayPoints).toBe(336);
    expect(allAway.bvmOutcome).toBe('loss');
    expect(allAway.leaguePoints).toEqual({ home: 0, away: 2 });
  });

  it('handles whole-tie 8:0 and 0:8 walkovers (16:0 / 0:16 sets, 336:0 / 0:336 points)', () => {
    const s = summarizeTie(
      makeTie({ tieWalkover: 'home_walkover_win', isHome: true }),
    );
    expect(s.homeMatches).toBe(8);
    expect(s.awayMatches).toBe(0);
    expect(s.homeSets).toBe(16);
    expect(s.homePoints).toBe(336);
    expect(s.bvmOutcome).toBe('win');
    expect(s.leaguePoints).toEqual({ home: 2, away: 0 });

    const awayWo = summarizeTie(
      makeTie({ tieWalkover: 'away_walkover_win', isHome: false }),
    );
    expect(awayWo.homeMatches).toBe(0);
    expect(awayWo.awayMatches).toBe(8);
    expect(awayWo.awaySets).toBe(16);
    expect(awayWo.awayPoints).toBe(336);
    expect(awayWo.bvmOutcome).toBe('win');
    expect(awayWo.leaguePoints).toEqual({ home: 0, away: 2 });
  });

  it('uses officialHeadlineScore fallback before sets are entered', () => {
    const s = summarizeTie(
      makeTie({
        disciplines: [],
        officialHeadlineScore: { home: 3, away: 5 },
        isHome: false,
      }),
    );
    expect(s.usesHeadlineFallback).toBe(true);
    expect(s.homeMatches).toBe(3);
    expect(s.awayMatches).toBe(5);
    expect(s.winner).toBe('away');
    expect(s.bvmOutcome).toBe('win');
  });

  it('computes team W-D-L record accurately across home and away ties', () => {
    const ties = [
      makeTie({ id: 't1', isHome: true }), // 6:2 win
      makeTie({
        id: 't2',
        isHome: false,
        disciplines: makeDisciplines({
          '1HD': 'home',
          '2HD': 'home',
          DD: 'home',
          '1HE': 'home',
          '2HE': 'away',
          '3HE': 'away',
          DE: 'away',
          GD: 'away',
        }),
      }), // 4:4 draw
      makeTie({
        id: 't3',
        isHome: false,
        disciplines: makeDisciplines({
          '1HD': 'home',
          '2HD': 'home',
          DD: 'home',
          '1HE': 'home',
          '2HE': 'home',
          '3HE': 'away',
          DE: 'away',
          GD: 'away',
        }),
      }), // away loss (BVM 3:5)
      makeTie({ id: 't4', status: 'scheduled', disciplines: [] }),
    ];

    const rec = computeTeamRecord('bvm-7', ties);
    expect(rec.played).toBe(3);
    expect(rec.wins).toBe(1);
    expect(rec.draws).toBe(1);
    expect(rec.losses).toBe(1);
    expect(rec.leaguePointsFor).toBe(3);
    expect(rec.leaguePointsAgainst).toBe(3);
    expect(rec.matchesFor).toBe(13);
    expect(rec.matchesAgainst).toBe(11);
  });

  it('aggregates 6-match Mini ties (nrw-6-21) including 3:3 draws and 6:0/12:0/252:0 walkovers', () => {
    const miniDisciplines: DisciplineMatch[] = MINI_DISCIPLINE_ORDER.map(
      (code, idx) => ({
        code,
        homePlayers: ['H'],
        awayPlayers: ['A'],
        sets:
          idx < 3
            ? [
                { home: 21, away: 10 },
                { home: 21, away: 12 },
              ]
            : [
                { home: 10, away: 21 },
                { home: 12, away: 21 },
              ],
        outcome: 'completed',
      }),
    );

    const draw = summarizeTie(
      makeTie({
        teamId: 'bvm-m2',
        category: 'jugend',
        disciplines: miniDisciplines,
      }),
    );
    expect(draw.decidedDisciplines).toBe(6);
    expect(draw.homeMatches).toBe(3);
    expect(draw.awayMatches).toBe(3);
    expect(draw.winner).toBe('draw');
    expect(draw.leaguePoints).toEqual({ home: 1, away: 1 });

    const wo = summarizeTie(
      makeTie({
        teamId: 'bvm-m2',
        category: 'jugend',
        disciplines: MINI_DISCIPLINE_ORDER.map((code) => ({
          code,
          homePlayers: [''],
          awayPlayers: [''],
          sets: [],
          outcome: 'pending',
        })),
        tieWalkover: 'home_walkover_win',
      }),
    );
    expect(wo.homeMatches).toBe(6);
    expect(wo.homeSets).toBe(12);
    expect(wo.homePoints).toBe(252);
    expect(wo.decidedDisciplines).toBe(6);
  });
});

describe('Matches without a result do not count', () => {
  const NO_RESULT = {
    homeMatches: 0,
    awayMatches: 0,
    winner: 'pending',
    bvmOutcome: 'pending',
    leaguePoints: { home: 0, away: 0 },
  };

  it('ignores a cancelled match, whatever somebody entered before', () => {
    expect(summarizeTie(makeTie({ status: 'cancelled' }))).toMatchObject({
      ...NO_RESULT,
      homeSets: 0,
      homePoints: 0,
      decidedDisciplines: 0,
    });
    expect(
      summarizeTie(
        makeTie({ status: 'cancelled', tieWalkover: 'home_walkover_win' }),
      ),
    ).toMatchObject(NO_RESULT);
    expect(
      summarizeTie(
        makeTie({
          status: 'cancelled',
          disciplines: [],
          officialHeadlineScore: { home: 5, away: 3 },
        }),
      ),
    ).toMatchObject({ ...NO_RESULT, usesHeadlineFallback: false });
  });

  it('is no 0:0 draw when a match is "Beendet" but nobody entered a result', () => {
    for (const disciplines of [[], emptyDisciplines(), emptyDisciplines('nrw-6-21')]) {
      expect(
        summarizeTie(makeTie({ status: 'completed', disciplines })),
      ).toMatchObject(NO_RESULT);
    }
    // A lineup without points is no result either
    const lineup = disciplinesWith({ '1HE': { homePlayers: ['Lukas Weber'] } });
    expect(
      summarizeTie(makeTie({ status: 'completed', disciplines: lineup })),
    ).toMatchObject(NO_RESULT);
  });

  it('leaves both kinds out of the record of the team', () => {
    const record = computeTeamRecord('bvm-7', [
      makeTie({ id: 'win' }),
      makeTie({ id: 'cancelled', status: 'cancelled' }),
      makeTie({ id: 'no-result', disciplines: emptyDisciplines() }),
      makeTie({ id: 'other-team', teamId: 'bvm-6' }),
    ]);
    expect(record).toMatchObject({
      played: 1,
      wins: 1,
      draws: 0,
      losses: 0,
      leaguePointsFor: 2,
      leaguePointsAgainst: 0,
    });
  });

  it('starts at zero without any match', () => {
    const record = computeTeamRecord('bvm-7', []);
    expect(record.teamId).toBe('bvm-7');
    expect(Object.values(record).filter((v) => v !== 0)).toEqual(['bvm-7']);
  });
});

describe('Matches with a part of the results', () => {
  const partial = disciplinesWith({
    '1HD': { sets: sets('21:14', '21:16'), outcome: 'completed' },
    '2HD': { sets: sets('14:21', '16:21'), outcome: 'completed' },
    '1HE': { sets: sets('21:14', '21:16'), outcome: 'completed' },
    '2HE': { sets: sets('21:14', '3:5'), outcome: 'live' },
  });

  it('has no winner while the match is live, but shows the score so far', () => {
    const s = summarizeTie(makeTie({ status: 'live', disciplines: partial }));
    expect(s).toMatchObject({
      homeMatches: 2,
      awayMatches: 1,
      decidedDisciplines: 3,
      liveDisciplines: 1,
      winner: 'pending',
      bvmOutcome: 'pending',
      leaguePoints: { home: 0, away: 0 },
    });
  });

  it('has a winner when all 8 or all 6 disciplines are decided, before "Beendet"', () => {
    expect(summarizeTie(makeTie({ status: 'live' })).bvmOutcome).toBe('win');
    const mini = MINI_DISCIPLINE_ORDER.map((code, i) => ({
      code,
      homePlayers: ['H'],
      awayPlayers: ['A'],
      sets: i < 2 ? sets('21:14', '21:16') : sets('14:21', '16:21'),
      outcome: 'completed' as const,
    }));
    expect(
      summarizeTie(makeTie({ status: 'live', disciplines: mini })),
    ).toMatchObject({ homeMatches: 2, awayMatches: 4, bvmOutcome: 'loss' });
    // Five of six: still open
    expect(
      summarizeTie(makeTie({ status: 'live', disciplines: mini.slice(0, 5) }))
        .bvmOutcome,
    ).toBe('pending');
  });

  it('counts two matches of one team on the same day', () => {
    const day = '2027-01-16';
    const record = computeTeamRecord('bvm-7', [
      makeTie({ id: 'm1', scheduledAt: `${day}T11:00:00+01:00` }),
      makeTie({
        id: 'm2',
        scheduledAt: `${day}T17:00:00+01:00`,
        isHome: false,
      }),
    ]);
    expect(record).toMatchObject({
      played: 2,
      wins: 1,
      losses: 1,
      matchesFor: 8,
      matchesAgainst: 8,
    });
  });
});
