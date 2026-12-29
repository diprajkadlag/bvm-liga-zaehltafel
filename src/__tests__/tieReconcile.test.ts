import { describe, expect, it } from 'vitest';
import { summarizeTie } from '../domain/aggregation';
import { reconcileTie } from '../domain/tieReconcile';
import { mergeTiesWithOverrides } from '../services/data/localAdapter';
import type { Tie } from '../types/domain';
import { disciplinesWith, makeTie, sets } from './helpers/leagueFixtures';

const LINEUP = disciplinesWith({
  '1HE': { homePlayers: ['Lukas Weber'] },
});
const SCORECARD = disciplinesWith({
  '1HE': {
    homePlayers: ['Lukas Weber'],
    awayPlayers: ['Paul Gast'],
    sets: sets('21:14', '21:16'),
    outcome: 'completed',
  },
});

/** The match in the official files, last changed on 16 January at 21:00. */
const official = (changes: Partial<Tie> = {}) =>
  makeTie({ revision: 2, updatedAt: '2027-01-16T21:00:00+01:00', ...changes });

/** The same match on a captain's phone. Each saved entry adds one revision. */
const entered = (changes: Partial<Tie> = {}) =>
  makeTie({
    revision: 9,
    updatedAt: '2027-01-14T20:00:00+01:00',
    disciplines: LINEUP,
    syncSource: 'local',
    ...changes,
  });

describe('Official result against the entry of a captain', () => {
  it('shows a newer official result, although the captain saved a lineup many times before', () => {
    const result = official({ status: 'completed', disciplines: SCORECARD });
    expect(reconcileTie(result, entered())).toBe(result);
    expect(reconcileTie(result, entered({ status: 'live' }))).toBe(result);
    expect(reconcileTie(result, entered({ status: 'completed' }))).toBe(result);
  });

  it('shows a newer cancellation, also when the captain finished the match', () => {
    const cancelled = official({ status: 'cancelled' });
    expect(
      reconcileTie(
        cancelled,
        entered({ status: 'completed', disciplines: SCORECARD }),
      ),
    ).toBe(cancelled);
  });

  it('adds the scorecard of the captain when the association has only a total', () => {
    const totalOnly = official({
      status: 'completed',
      officialHeadlineScore: { home: 5, away: 3 },
    });
    for (const status of ['scheduled', 'live', 'completed'] as const) {
      const shown = reconcileTie(
        totalOnly,
        entered({ status, disciplines: SCORECARD }),
      );
      expect(shown.status).toBe('completed');
      expect(shown.disciplines).toEqual(SCORECARD);
      expect(summarizeTie(shown)).toMatchObject({
        homeMatches: 5,
        awayMatches: 3,
      });
    }
  });

  it('shows an official walkover', () => {
    const walkover = official({
      status: 'completed',
      tieWalkover: 'home_walkover_win',
      officialHeadlineScore: { home: 8, away: 0 },
    });
    const shown = reconcileTie(walkover, entered());
    expect(summarizeTie(shown)).toMatchObject({ homeMatches: 8, awayMatches: 0 });
  });

  it('keeps a correction that the captain made after the official result', () => {
    const result = official({ status: 'completed', disciplines: LINEUP });
    const corrected = entered({
      status: 'completed',
      disciplines: SCORECARD,
      updatedAt: '2027-01-16T21:00:01+01:00',
    });
    expect(reconcileTie(result, corrected).disciplines).toEqual(SCORECARD);
  });

  it('compares the times as moments, not as text', () => {
    // 21:00 in Berlin is 20:00 UTC, so the phone saved half an hour later
    const result = official({ status: 'completed', disciplines: SCORECARD });
    const savedAt = (updatedAt: string) =>
      entered({
        updatedAt,
        disciplines: disciplinesWith({
          '1HE': { sets: sets('14:21', '16:21'), outcome: 'completed', updatedAt },
        }),
      });
    const later = savedAt('2027-01-16T20:30:00.000Z');
    expect(reconcileTie(result, later).disciplines).toEqual(later.disciplines);
    const earlier = savedAt('2027-01-16T19:30:00.000Z');
    expect(reconcileTie(result, earlier)).toBe(result);
  });
});

describe('Entry of a captain against the official schedule', () => {
  it('keeps the lineup and takes date, hall and names from the schedule', () => {
    const moved = official({
      matchday: 9,
      scheduledAt: '2027-02-20T15:00:00+01:00',
      venueId: 'westenergie',
      awayTeamName: 'TV Werden 2',
      opponentName: 'TV Werden 2',
    });
    const shown = reconcileTie(moved, entered({ guestLineupToken: 'token-123' }));
    expect(shown).toMatchObject({
      matchday: 9,
      scheduledAt: '2027-02-20T15:00:00+01:00',
      venueId: 'westenergie',
      awayTeamName: 'TV Werden 2',
      opponentName: 'TV Werden 2',
    });
    expect(shown.disciplines).toEqual(LINEUP);
    expect(shown.revision).toBe(9);
    expect(shown.guestLineupToken).toBe('token-123');
  });

  it('ends "Verlegt" when the schedule has the new date, and not before', () => {
    const postponed = entered({ status: 'postponed' });
    expect(reconcileTie(official(), postponed).status).toBe('postponed');
    expect(
      reconcileTie(
        official({ scheduledAt: '2027-02-20T15:00:00+01:00' }),
        postponed,
      ).status,
    ).toBe('scheduled');
  });

  it('keeps a live match live when only its date changed', () => {
    expect(
      reconcileTie(
        official({ scheduledAt: '2027-01-16T17:30:00+01:00' }),
        entered({ status: 'live' }),
      ).status,
    ).toBe('live');
  });

  it('keeps the lineup when the schedule changed later or more often', () => {
    for (const revision of [2, 9, 10]) {
      const shown = reconcileTie(official({ revision }), entered());
      expect(shown.disciplines).toEqual(LINEUP);
    }
  });

  it('survives a broken time stamp', () => {
    const result = official({ status: 'completed', disciplines: SCORECARD });
    expect(reconcileTie(result, entered({ updatedAt: '' }))).toBe(result);
    const broken = official({ status: 'completed', updatedAt: 'gestern' });
    expect(reconcileTie(broken, entered()).disciplines).toEqual(LINEUP);
  });
});

describe('List of all matches with the entries on this device', () => {
  const early = makeTie({
    id: '2026-27-bvm-7-m1',
    scheduledAt: '2027-01-16T11:00:00+01:00',
  });
  const late = makeTie({
    id: '2026-27-bvm-7-m2',
    scheduledAt: '2027-01-16T17:00:00+01:00',
  });

  it('changes only the right one of two matches of a team on one day', () => {
    const merged = mergeTiesWithOverrides([late, early], {
      [late.id]: { ...late, revision: 5, status: 'live' },
    });
    expect(merged.map((t) => [t.id, t.status])).toEqual([
      ['2026-27-bvm-7-m1', 'scheduled'],
      ['2026-27-bvm-7-m2', 'live'],
    ]);
  });

  it('keeps an imported match that the schedule does not have', () => {
    const friendly = makeTie({
      id: 'freundschaftsspiel',
      scheduledAt: '2027-01-10T11:00:00+01:00',
    });
    expect(
      mergeTiesWithOverrides([early], { [friendly.id]: friendly }).map(
        (t) => t.id,
      ),
    ).toEqual(['freundschaftsspiel', '2026-27-bvm-7-m1']);
  });

  it('works without matches and without entries', () => {
    expect(mergeTiesWithOverrides([], {})).toEqual([]);
    expect(mergeTiesWithOverrides([early], {})).toEqual([early]);
  });
});
