import { describe, expect, it } from 'vitest';
import { getCardFaces } from '../design/TieCards';
import { describeTie, getTieView, isRunning } from '../design/tieView';
import { DISCIPLINE_ORDER, type DisciplineMatch, type Tie } from '../types/domain';

/** 23 January 2027, 18:00 in Germany */
const START = '2027-01-23T17:00:00.000Z';
const at = (iso: string) => new Date(iso).getTime();
const game = (code: DisciplineMatch['code'], isWon: boolean): DisciplineMatch => ({
  code,
  homePlayers: [],
  awayPlayers: [],
  sets: isWon ? [{ home: 21, away: 12 }, { home: 21, away: 14 }] : [],
  outcome: isWon ? 'completed' : 'pending',
});
const tieWith = (won: number, status: Tie['status'] = 'scheduled'): Tie => ({
  id: 't1',
  season: '2026-27',
  teamId: 'bvm-7',
  category: 'senioren',
  matchday: 9,
  isHome: true,
  homeTeamName: '1. BV Mülheim 7',
  awayTeamName: 'Muster 2',
  opponentName: 'Muster 2',
  scheduledAt: START,
  venueId: 'v1',
  status,
  disciplines: DISCIPLINE_ORDER.map((code, index) => game(code, index < won)),
  revision: 1,
  updatedAt: START,
});
const viewAt = (tie: Tie, nowMs: number) => getTieView(tie, undefined, nowMs);
const digits = (tie: Tie, nowMs: number) =>
  getCardFaces(viewAt(tie, nowMs)).map((face) => face.value);

describe('A match with results, but without the button "Live"', () => {
  it('runs on the day of the match as soon as one game has a result', () => {
    const now = at('2027-01-23T17:40:00.000Z');
    expect(isRunning(tieWith(1), now)).toBe(true);
    expect(viewAt(tieWith(1), now).state).toBe('live');
    expect(digits(tieWith(1), now)).toEqual([1, 0]);
    expect(viewAt(tieWith(0), now).state).toBe('waiting');
    expect(digits(tieWith(0), now)).toEqual(['–', '–']);
  });

  it('does not run on another day', () => {
    const before = at('2027-01-20T12:00:00.000Z');
    expect(viewAt(tieWith(1), before).state).toBe('soon');
    const later = at('2027-01-24T12:00:00.000Z');
    expect(viewAt(tieWith(3), later).state).toBe('open');
    expect(digits(tieWith(3), later)).toEqual([3, 0]);
    expect(describeTie(viewAt(tieWith(3), later))).toContain('3 zu 0, Offen');
  });

  it('is over when all games have a result', () => {
    const now = at('2027-01-23T19:30:00.000Z');
    expect(viewAt(tieWith(8), now)).toMatchObject({ state: 'played', result: 'Sieg' });
    expect(isRunning(tieWith(8), now)).toBe(false);
  });

  it('stays live until the captain ends it', () => {
    const now = at('2027-01-23T19:30:00.000Z');
    expect(viewAt(tieWith(8, 'live'), now).state).toBe('live');
    expect(viewAt(tieWith(3, 'cancelled'), now).state).toBe('cancelled');
  });
});
