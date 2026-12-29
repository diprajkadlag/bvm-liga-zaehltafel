import { describe, expect, it } from 'vitest';
import {
  buildLiveDateStrip,
  filterTiesForDate,
  formatCompactDateTabLabel,
  formatFullDateHeading,
} from '../domain/liveDateStrip';
import type { Team, Tie } from '../types/domain';

function makeTie(overrides: Partial<Tie> & { id: string }): Tie {
  return {
    season: '2026/27',
    teamId: 'bvm-7',
    category: 'senioren',
    matchday: 1,
    scheduledAt: '2027-01-16T18:00:00+01:00',
    isHome: true,
    homeTeamName: '1. BV Mülheim 7',
    awayTeamName: 'Gegner',
    opponentName: 'Gegner',
    venueId: 'ludwig-wolker',
    status: 'scheduled',
    tieWalkover: null,
    disciplines: [],
    revision: 1,
    updatedAt: '2026-12-28T10:00:00Z',
    ...overrides,
  };
}

describe('liveDateStrip pure helpers', () => {
  it('formats compact German tab labels and full date headings in Europe/Berlin', () => {
    expect(formatCompactDateTabLabel('2026-12-19')).toBe('Sa 19.12.');
    expect(formatCompactDateTabLabel('2027-01-08')).toBe('Fr 8.1.');
    expect(formatCompactDateTabLabel('2027-01-16')).toBe('Sa 16.1.');
    expect(formatFullDateHeading('2027-01-16')).toMatch(/Samstag.*16.*Januar.*2027/);
  });

  it('always includes todayKey chronologically, excludes cancelled ties, and flags live/myTeam dots', () => {
    const ties: Tie[] = [
      makeTie({
        id: 'past-1',
        teamId: 'bvm-3',
        scheduledAt: '2026-12-19T18:00:00+01:00',
        status: 'completed',
      }),
      makeTie({
        id: 'future-1',
        teamId: 'bvm-7',
        scheduledAt: '2027-01-16T18:00:00+01:00',
        status: 'scheduled',
      }),
      makeTie({
        id: 'cancelled-1',
        teamId: 'bvm-4',
        scheduledAt: '2027-01-09T15:00:00+01:00',
        status: 'cancelled',
      }),
      makeTie({
        id: 'live-1',
        teamId: 'bvm-5',
        scheduledAt: '2027-01-23T18:00:00+01:00',
        status: 'live',
      }),
    ];

    const entries = buildLiveDateStrip(ties, '2026-12-28', 'bvm-7');
    expect(entries.map((e) => e.dateKey)).toEqual([
      '2026-12-19',
      '2026-12-28',
      '2027-01-16',
      '2027-01-23',
    ]);
    expect(entries[1]).toMatchObject({
      dateKey: '2026-12-28',
      label: 'Heute',
      isToday: true,
      // The live match of another date is in the list of today, too
      tieCount: 1,
      hasLive: true,
    });
    expect(entries[2]).toMatchObject({
      dateKey: '2027-01-16',
      label: 'Sa 16.1.',
      hasMyTeam: true,
      hasLive: false,
    });
    expect(entries[3]).toMatchObject({
      dateKey: '2027-01-23',
      hasLive: true,
    });
  });

  it('filters ties for a date and prioritizes myTeam, then live status, then kickoff time and team number', () => {
    const teamsById = new Map<string, Team>([
      [
        'bvm-3',
        {
          id: 'bvm-3',
          number: 3,
          name: '1. BV Mülheim 3',
          shortName: 'BVM 3',
          category: 'senioren',
          season: '2026/27',
          division: 'Oberliga',
          scoringFormat: 'nrw-8-21',
          defaultVenueId: 'ludwig-wolker',
          roster: [],
        },
      ],
      [
        'bvm-7',
        {
          id: 'bvm-7',
          number: 7,
          name: '1. BV Mülheim 7',
          shortName: 'BVM 7',
          category: 'senioren',
          season: '2026/27',
          division: 'Kreisliga',
          scoringFormat: 'nrw-8-21',
          defaultVenueId: 'ludwig-wolker',
          roster: [],
        },
      ],
    ]);

    const ties: Tie[] = [
      makeTie({
        id: 't-bvm3-early',
        teamId: 'bvm-3',
        scheduledAt: '2027-01-16T15:00:00+01:00',
        status: 'scheduled',
      }),
      makeTie({
        id: 't-bvm7-late',
        teamId: 'bvm-7',
        scheduledAt: '2027-01-16T18:00:00+01:00',
        status: 'scheduled',
      }),
      makeTie({
        id: 't-bvm3-live-other-day',
        teamId: 'bvm-3',
        scheduledAt: '2027-01-23T18:00:00+01:00',
        status: 'live',
      }),
    ];

    const jan16 = filterTiesForDate(
      ties,
      '2027-01-16',
      '2026-12-28',
      'bvm-7',
      teamsById,
    );
    expect(jan16.map((t) => t.id)).toEqual(['t-bvm7-late', 't-bvm3-early']);

    // On Heute, any tie with status === 'live' surfaces regardless of scheduled date
    const todayLive = filterTiesForDate(
      ties,
      '2026-12-28',
      '2026-12-28',
      'bvm-7',
      teamsById,
    );
    expect(todayLive.map((t) => t.id)).toEqual(['t-bvm3-live-other-day']);
  });
});

describe('A matchday on the Live page', () => {
  const TODAY = '2027-01-16';
  const at = (time: string, date = TODAY) => `${date}T${time}:00+01:00`;
  const ids = (ties: Tie[]) => ties.map((t) => t.id);

  it('keeps the finished matches of today in the list', () => {
    const ties = [
      makeTie({ id: 'done', scheduledAt: at('11:00'), status: 'completed' }),
      makeTie({ id: 'open', scheduledAt: at('17:00') }),
      makeTie({ id: 'off', scheduledAt: at('12:00'), status: 'cancelled' }),
    ];
    expect(ids(filterTiesForDate(ties, TODAY, TODAY))).toEqual(['done', 'open']);
    const allDone = ties.map((t) => ({ ...t, status: 'completed' as const }));
    expect(filterTiesForDate(allDone, TODAY, TODAY)).toHaveLength(3);
    const today = buildLiveDateStrip(ties, TODAY).find((e) => e.isToday);
    expect(today?.tieCount).toBe(2);
  });

  it('shows a live match of yesterday today, and also on its own day', () => {
    const late = makeTie({
      id: 'late',
      scheduledAt: at('20:30', '2027-01-15'),
      status: 'live',
    });
    expect(ids(filterTiesForDate([late], TODAY, TODAY))).toEqual(['late']);
    expect(ids(filterTiesForDate([late], '2027-01-15', TODAY))).toEqual(['late']);
    expect(filterTiesForDate([late], '2027-01-17', TODAY)).toEqual([]);
  });

  it('shows both matches of a team on one day in the order of their start', () => {
    const ties = [
      makeTie({ id: 'second', scheduledAt: at('17:00') }),
      makeTie({ id: 'first', scheduledAt: at('11:00') }),
    ];
    expect(ids(filterTiesForDate(ties, TODAY, TODAY, 'bvm-7'))).toEqual([
      'first',
      'second',
    ]);
  });

  it('puts a match at midnight on the day that begins', () => {
    const midnight = makeTie({ id: 'midnight', scheduledAt: at('00:00') });
    expect(ids(filterTiesForDate([midnight], TODAY, TODAY))).toEqual(['midnight']);
    expect(filterTiesForDate([midnight], '2027-01-15', TODAY)).toEqual([]);
    expect(
      buildLiveDateStrip([midnight], '2027-01-15').map((e) => e.dateKey),
    ).toEqual(['2027-01-15', TODAY]);
  });

  it('has only today when there is no match at all', () => {
    expect(buildLiveDateStrip([], TODAY)).toEqual([
      expect.objectContaining({ dateKey: TODAY, isToday: true, tieCount: 0 }),
    ]);
    expect(filterTiesForDate([], TODAY, TODAY)).toEqual([]);
  });
});
