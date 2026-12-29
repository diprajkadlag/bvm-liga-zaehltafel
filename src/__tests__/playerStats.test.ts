import { describe, expect, it } from 'vitest';
import type { Tie } from '../types/domain';
import { buildPlayerRecordMap, computePlayerStats } from '../utils/playerStats';

const sampleTies: Tie[] = [
  {
    id: 'tie-1',
    season: '2026/27',
    teamId: 'bvm-7',
    category: 'senioren',
    matchday: 1,
    scheduledAt: '2026-09-12T18:00:00+02:00',
    isHome: true,
    homeTeamName: '1. BV Mülheim 7',
    awayTeamName: 'Gegner A',
    opponentName: 'Gegner A',
    venueId: 'ludwig-wolker',
    status: 'completed',
    disciplines: [
      {
        code: '1HE',
        homePlayers: ['Max Mustermann'],
        awayPlayers: ['Opp 1'],
        sets: [
          { home: 21, away: 15 },
          { home: 21, away: 18 },
        ],
        outcome: 'completed',
      },
      {
        code: '1HD',
        homePlayers: ['Max Mustermann', 'Tim Tester'],
        awayPlayers: ['Opp 1', 'Opp 2'],
        sets: [
          { home: 18, away: 21 },
          { home: 21, away: 19 },
          { home: 19, away: 21 },
        ],
        outcome: 'completed',
      },
      {
        code: 'GD',
        homePlayers: ['Tim Tester', 'Anna Beispiel'],
        awayPlayers: ['Opp M', 'Opp F'],
        sets: [
          { home: 21, away: 10 },
          { home: 21, away: 12 },
        ],
        outcome: 'completed',
      },
      {
        code: 'DE',
        homePlayers: ['Anna Beispiel'],
        awayPlayers: [''],
        sets: [],
        outcome: 'home_walkover_win',
      },
      {
        code: 'DD',
        homePlayers: ['Anna Beispiel', 'Lisa Muster'],
        awayPlayers: ['Opp F1', 'Opp F2'],
        sets: [],
        outcome: 'double_walkover',
      },
      {
        code: '2HE',
        homePlayers: ['Open Player'],
        awayPlayers: ['Opp 2'],
        sets: [],
        outcome: 'pending',
      },
    ],
    revision: 1,
    updatedAt: '2026-09-12T20:00:00+02:00',
  },
  {
    id: 'tie-2',
    season: '2026/27',
    teamId: 'bvm-6',
    category: 'senioren',
    matchday: 2,
    scheduledAt: '2026-09-26T18:00:00+02:00',
    isHome: false,
    homeTeamName: 'Gegner B',
    awayTeamName: '1. BV Mülheim 6',
    opponentName: 'Gegner B',
    venueId: 'other',
    status: 'completed',
    disciplines: [
      {
        code: '2HE',
        homePlayers: ['Opp B'],
        awayPlayers: ['Tim Tester'],
        sets: [
          { home: 11, away: 21 },
          { home: 14, away: 21 },
        ],
        outcome: 'home_retired',
      },
      {
        code: 'DE',
        homePlayers: ['Opp F'],
        awayPlayers: ['Anna Beispiel'],
        sets: [],
        outcome: 'home_walkover_win',
      },
    ],
    revision: 1,
    updatedAt: '2026-09-26T20:00:00+02:00',
  },
];

describe('computePlayerStats & buildPlayerRecordMap', () => {
  it('returns empty array for empty ties', () => {
    expect(computePlayerStats([])).toEqual([]);
  });

  it('aggregates overall stats across home and away ties, handling walkovers fairly', () => {
    const overall = computePlayerStats(sampleTies, { teamId: 'all' });
    const anna = overall.find((r) => r.playerName === 'Anna Beispiel')!;
    expect(anna.played).toBe(3);
    expect(anna.wins).toBe(2);
    expect(anna.losses).toBe(1);
    expect(anna.walkoverWins).toBe(1);
    expect(anna.walkoverLosses).toBe(1);
    expect(anna.walkoverCount).toBe(2);
    // Only the regular GD match (42:22) contributes to ball points (walkover 42:0/0:42 excluded)
    expect(anna.pointsFor).toBe(42);
    expect(anna.pointsAgainst).toBe(22);
    expect(anna.pointDiff).toBe(20);
    // Double walkover & pending matches must not appear
    expect(overall.some((r) => r.playerName === 'Lisa Muster')).toBe(false);
    expect(overall.some((r) => r.playerName === 'Open Player')).toBe(false);
  });

  it('filters accurately by category (singles / doubles / mixed) and teamId', () => {
    const singlesBvm7 = computePlayerStats(sampleTies, {
      teamId: 'bvm-7',
      category: 'singles',
    });
    expect(singlesBvm7.map((r) => r.playerName)).toEqual([
      'Max Mustermann',
      'Anna Beispiel',
    ]);

    const doublesBvm7 = computePlayerStats(sampleTies, {
      teamId: 'bvm-7',
      category: 'doubles',
    });
    expect(doublesBvm7.map((r) => r.playerName)).toEqual([
      'Max Mustermann',
      'Tim Tester',
    ]);
    expect(doublesBvm7[0]?.wins).toBe(0);
    expect(doublesBvm7[0]?.losses).toBe(1);

    const mixed = computePlayerStats(sampleTies, { category: 'mixed' });
    expect(mixed).toHaveLength(2);
    expect(mixed.every((r) => r.winRate === 100)).toBe(true);
  });

  it('supports sorting by wins, played, and winRate', () => {
    const byWins = computePlayerStats(sampleTies, { sortBy: 'wins' });
    expect(byWins[0]?.wins).toBe(2);

    const byPlayed = computePlayerStats(sampleTies, { sortBy: 'played' });
    expect(byPlayed[0]?.played).toBe(3);

    const recordMap = buildPlayerRecordMap(sampleTies, 'bvm-7');
    expect(recordMap.get('Max Mustermann')).toEqual({
      wins: 1,
      losses: 1,
      played: 2,
      winRate: 50,
    });
  });

  it('categorizes 6-match Mini disciplines (1D/2D as doubles, 1E-4E as singles)', () => {
    const miniTie: Tie = {
      ...sampleTies[0]!,
      id: 'tie-mini',
      teamId: 'bvm-m2',
      category: 'jugend',
      disciplines: [
        {
          code: '1D',
          homePlayers: ['Kid A', 'Kid B'],
          awayPlayers: ['Opp 1', 'Opp 2'],
          sets: [
            { home: 21, away: 10 },
            { home: 21, away: 12 },
          ],
          outcome: 'completed',
        },
        {
          code: '1E',
          homePlayers: ['Kid A'],
          awayPlayers: ['Opp 1'],
          sets: [
            { home: 15, away: 21 },
            { home: 18, away: 21 },
          ],
          outcome: 'completed',
        },
      ],
    };

    expect(computePlayerStats([miniTie], { category: 'singles' }).map((r) => r.playerName)).toEqual(['Kid A']);
    expect(computePlayerStats([miniTie], { category: 'doubles' })).toHaveLength(2);
    expect(computePlayerStats([miniTie], { category: 'mixed' })).toEqual([]);
  });

  it('skips tieWalkover ties and merges case-variant player names', () => {
    const walkoverTie: Tie = {
      ...sampleTies[0]!,
      id: 'tie-wo',
      tieWalkover: 'home_walkover_win',
    };
    expect(computePlayerStats([walkoverTie])).toEqual([]);

    const mixedCaseTie: Tie = {
      ...sampleTies[0]!,
      id: 'tie-case',
      disciplines: [
        {
          code: '1HE',
          homePlayers: ['Max Müller'],
          awayPlayers: ['Opp 1'],
          sets: [
            { home: 21, away: 10 },
            { home: 21, away: 12 },
          ],
          outcome: 'completed',
        },
        {
          code: '2HE',
          homePlayers: ['max müller'],
          awayPlayers: ['Opp 2'],
          sets: [
            { home: 21, away: 15 },
            { home: 21, away: 17 },
          ],
          outcome: 'completed',
        },
      ],
    };
    const rows = computePlayerStats([mixedCaseTie]);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.played).toBe(2);
    expect(rows[0]?.wins).toBe(2);
  });
});
