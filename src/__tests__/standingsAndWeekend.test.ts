import { describe, expect, it } from 'vitest';
import { getTeamStandingRank } from '../domain/standings';
import { groupTiesByWeekend } from '../domain/weekendGrouping';
import type { StandingsRow, TeamStandings, Tie, Venue } from '../types/domain';
import { HOME_HALL, makeTie as makeHomeTie } from './helpers/leagueFixtures';

function makeRow(partial: Partial<StandingsRow> & { teamName: string }): StandingsRow {
  return {
    rank: 1,
    isBvm: false,
    played: 4,
    wins: 2,
    draws: 0,
    losses: 2,
    leaguePointsFor: 4,
    leaguePointsAgainst: 4,
    matchesFor: 16,
    matchesAgainst: 16,
    setsFor: 32,
    setsAgainst: 32,
    pointsFor: 1000,
    pointsAgainst: 1000,
    zone: 'none',
    ...partial,
  };
}

describe('getTeamStandingRank', () => {
  it('finds BVM rank or returns null for empty standings', () => {
    const tables: TeamStandings[] = [
      {
        teamId: 'bvm-7',
        season: '2026/27',
        division: 'Kreisliga Nord 1',
        updatedAt: '2026-12-27T00:00:00Z',
        rows: [
          makeRow({ rank: 1, teamName: 'Other', isBvm: false }),
          makeRow({ rank: 2, teamName: '1. BV Mülheim 7', isBvm: true }),
        ],
      },
      {
        teamId: 'bvm-1',
        season: '2026/27',
        division: '1. Bundesliga',
        updatedAt: '2026-12-27T00:00:00Z',
        rows: [],
      },
    ];

    expect(getTeamStandingRank(tables, 'bvm-7')).toBe(2);
    expect(getTeamStandingRank(tables, 'bvm-1')).toBeNull();
    expect(getTeamStandingRank(tables, 'bvm-99')).toBeNull();
  });
});

describe('groupTiesByWeekend', () => {
  it('groups Fri/Sat/Sun ties into weekend buckets and detects home-hall clusters', () => {
    const venuesById = new Map<string, Venue>([
      [
        'ludwig-wolker',
        {
          id: 'ludwig-wolker',
          name: 'Sporthalle',
          street: 'Ludwig-Wolker-Str. 35',
          postalCode: '45468',
          city: 'Mülheim an der Ruhr',
        },
      ],
    ]);

    const makeTie = (id: string, teamId: string, scheduledAt: string, isHome: boolean): Tie => ({
      id,
      season: '2026/27',
      teamId,
      category: 'senioren',
      matchday: 1,
      scheduledAt,
      isHome,
      homeTeamName: isHome ? `1. BV Mülheim ${teamId.slice(-1)}` : 'Gegner',
      awayTeamName: isHome ? 'Gegner' : `1. BV Mülheim ${teamId.slice(-1)}`,
      opponentName: 'Gegner',
      venueId: 'ludwig-wolker',
      status: 'scheduled',
      disciplines: [],
      revision: 1,
      updatedAt: scheduledAt,
    });

    const ties: Tie[] = [
      makeTie('t-sun', 'bvm-4', '2027-01-24T11:00:00+01:00', false),
      makeTie('t-sat-2', 'bvm-7', '2027-01-23T18:00:00+01:00', true),
      makeTie('t-sat-1', 'bvm-5', '2027-01-23T16:00:00+01:00', true),
      makeTie('t-mon', 'bvm-3', '2027-01-25T20:00:00+01:00', false),
      makeTie('t-next', 'bvm-6', '2027-02-06T18:00:00+01:00', true),
    ];

    const groups = groupTiesByWeekend(ties, venuesById);
    expect(groups).toHaveLength(2);
    expect(groups[0]?.label).toBe('22.01. – 24.01.2027');
    expect(groups[0]?.ties.map((t) => t.id)).toEqual([
      't-sat-1',
      't-sat-2',
      't-sun',
      't-mon',
    ]);
    expect(groups[0]?.homeHallClusters).toHaveLength(1);
    expect(groups[0]?.homeHallClusters[0]?.ties.map((t) => t.id)).toEqual([
      't-sat-1',
      't-sat-2',
    ]);
    expect(groups[1]?.homeHallClusters).toHaveLength(0);
  });
});

describe('Home matchday in the weekend view', () => {
  const halls = new Map<string, Venue>([[HOME_HALL.id, HOME_HALL]]);
  const homeTie = (id: string, scheduledAt: string, changes: Partial<Tie> = {}) =>
    makeHomeTie({ id, scheduledAt, ...changes });
  const clustersOf = (ties: Tie[]) =>
    groupTiesByWeekend(ties, halls).flatMap((w) => w.homeHallClusters);

  it('needs two home matches that take place', () => {
    const first = homeTie('a', '2027-01-16T15:00:00+01:00');
    const second = homeTie('b', '2027-01-16T18:00:00+01:00');
    expect(clustersOf([first, second])).toHaveLength(1);
    const cancelled: Tie = { ...second, status: 'cancelled' };
    expect(clustersOf([first, cancelled])).toEqual([]);
    // The cancelled match stays in the list of the weekend
    expect(groupTiesByWeekend([first, cancelled], halls)[0]?.ties).toHaveLength(2);
    const third = homeTie('c', '2027-01-16T20:00:00+01:00');
    expect(
      clustersOf([first, cancelled, third])[0]?.ties.map((t) => t.id),
    ).toEqual(['a', 'c']);
  });

  it('does not join two halls, two days or an away match', () => {
    const first = homeTie('a', '2027-01-16T15:00:00+01:00');
    expect(
      clustersOf([
        first,
        homeTie('b', '2027-01-16T18:00:00+01:00', { venueId: 'westenergie' }),
        homeTie('c', '2027-01-17T11:00:00+01:00'),
        homeTie('d', '2027-01-16T18:00:00+01:00', { isHome: false }),
      ]),
    ).toEqual([]);
  });

  it.each([
    [
      'summer time',
      '2027-03-27T18:00:00+01:00',
      '2027-03-28T11:00:00+02:00',
      '26.03. – 28.03.2027',
    ],
    [
      'winter time',
      '2026-10-24T18:00:00+02:00',
      '2026-10-25T11:00:00+01:00',
      '23.10. – 25.10.2026',
    ],
  ])('keeps the weekend of the change to %s together', (_name, sat, sun, label) => {
    const weekends = groupTiesByWeekend([homeTie('b', sun), homeTie('a', sat)], halls);
    expect(weekends.map((w) => [w.label, w.ties.map((t) => t.id)])).toEqual([
      [label, ['a', 'b']],
    ]);
  });

  it('puts a match at midnight on its own day', () => {
    // Monday 00:00 belongs to the weekend before, Tuesday 00:00 to the next one
    expect(
      groupTiesByWeekend(
        [
          homeTie('monday', '2027-01-18T00:00:00+01:00'),
          homeTie('tuesday', '2027-01-19T00:00:00+01:00'),
        ],
        halls,
      ).map((w) => w.startDateKey),
    ).toEqual(['2027-01-15', '2027-01-22']);
  });

  it('is empty without matches', () => {
    expect(groupTiesByWeekend([], halls)).toEqual([]);
  });
});
