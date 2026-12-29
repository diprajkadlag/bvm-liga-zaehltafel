import { describe, expect, it } from 'vitest';
import {
  canIncrementScore,
  createEmptyDisciplines,
  evaluateDiscipline,
  findDuplicatePlayers,
  getSetWinner,
  getWinnerFromSets,
  isThirdSetAllowed,
  validateDisciplineSets,
  validateSetScore,
} from '../domain/scoring';
import type { DisciplineMatch, SetScore } from '../types/domain';
import { sets } from './helpers/leagueFixtures';

describe('Badminton set scoring rules (21pt, 2-pt lead, 30-pt cap)', () => {
  it('accepts standard 21-point wins (21:0 .. 21:19)', () => {
    expect(getSetWinner({ home: 21, away: 0 })).toBe('home');
    expect(getSetWinner({ home: 21, away: 19 })).toBe('home');
    expect(getSetWinner({ home: 14, away: 21 })).toBe('away');
    expect(getSetWinner({ home: 19, away: 21 })).toBe('away');
  });

  it('accepts overtime deuce wins (22:20 .. 29:27)', () => {
    expect(getSetWinner({ home: 22, away: 20 })).toBe('home');
    expect(getSetWinner({ home: 24, away: 22 })).toBe('home');
    expect(getSetWinner({ home: 27, away: 29 })).toBe('away');
  });

  it('accepts BOTH 30:28 and 30:29 sudden-death cap outcomes', () => {
    expect(getSetWinner({ home: 30, away: 28 })).toBe('home');
    expect(getSetWinner({ home: 30, away: 29 })).toBe('home');
    expect(getSetWinner({ home: 28, away: 30 })).toBe('away');
    expect(getSetWinner({ home: 29, away: 30 })).toBe('away');
  });

  it('rejects unfinished or impossible scores in final mode', () => {
    expect(validateSetScore({ home: 21, away: 20 }, 'final').valid).toBe(false);
    expect(validateSetScore({ home: 20, away: 20 }, 'final').valid).toBe(false);
    expect(validateSetScore({ home: 15, away: 10 }, 'final').valid).toBe(false);
    expect(validateSetScore({ home: 22, away: 19 }, 'final').valid).toBe(false);
    expect(validateSetScore({ home: 30, away: 27 }, 'final').valid).toBe(false);
    expect(validateSetScore({ home: 31, away: 29 }, 'final').valid).toBe(false);
    expect(validateSetScore({ home: -1, away: 21 }, 'final').valid).toBe(false);
    expect(validateSetScore({ home: 21.5, away: 18 }, 'final').valid).toBe(
      false,
    );

    const finishedTooShort = validateDisciplineSets(
      [
        { home: 15, away: 10 },
        { home: 21, away: 18 },
      ],
      'completed',
    );
    expect(finishedTooShort.valid).toBe(false);

    const tooManySets = validateDisciplineSets(
      [
        { home: 21, away: 18 },
        { home: 18, away: 21 },
        { home: 21, away: 17 },
        { home: 21, away: 15 },
      ],
      'completed',
    );
    expect(tooManySets.valid).toBe(false);

    const oneSetCompleted = validateDisciplineSets(
      [{ home: 21, away: 10 }],
      'completed',
    );
    expect(oneSetCompleted.valid).toBe(false);

    const splitSetsIncomplete = validateDisciplineSets(
      [
        { home: 21, away: 18 },
        { home: 18, away: 21 },
      ],
      'completed',
    );
    expect(splitSetsIncomplete.valid).toBe(false);
  });

  it('evaluates full 3-set matches accurately and ignores illegal Set 3 after 2:0', () => {
    const threeSet: DisciplineMatch = {
      code: '1HD',
      homePlayers: ['H1', 'H2'],
      awayPlayers: ['A1', 'A2'],
      sets: [
        { home: 21, away: 18 },
        { home: 19, away: 21 },
        { home: 21, away: 17 },
      ],
      outcome: 'completed',
    };
    expect(validateDisciplineSets(threeSet.sets, 'completed').valid).toBe(true);
    expect(getWinnerFromSets(threeSet.sets)).toBe('home');
    const ev3 = evaluateDiscipline(threeSet);
    expect(ev3.matchPoints).toEqual([1, 0]);
    expect(ev3.setsWon).toEqual([2, 1]);
    expect(ev3.points).toEqual([61, 56]);
    expect(ev3.displaySets).toEqual(['21:18', '19:21', '21:17']);

    const twoSetWithGarbage: DisciplineMatch = {
      ...threeSet,
      sets: [
        { home: 21, away: 12 },
        { home: 21, away: 14 },
        { home: 10, away: 21 },
      ],
    };
    const ev2 = evaluateDiscipline(twoSetWithGarbage);
    expect(ev2.setsWon).toEqual([2, 0]);
    expect(ev2.points).toEqual([42, 26]);
    expect(ev2.displaySets).toEqual(['21:12', '21:14']);
  });

  it('allows valid in-progress scores in live mode', () => {
    expect(validateSetScore({ home: 0, away: 0 }, 'live').valid).toBe(true);
    expect(validateSetScore({ home: 18, away: 16 }, 'live').valid).toBe(true);
    expect(validateSetScore({ home: 21, away: 20 }, 'live').valid).toBe(true);
    expect(validateSetScore({ home: 29, away: 29 }, 'live').valid).toBe(true);
  });

  it('blocks live stepper increments past a finished set', () => {
    expect(canIncrementScore({ home: 20, away: 18 }, 'home')).toBe(true);
    expect(canIncrementScore({ home: 21, away: 18 }, 'home')).toBe(false);
    expect(canIncrementScore({ home: 21, away: 18 }, 'away')).toBe(false);
    expect(canIncrementScore({ home: 29, away: 29 }, 'home')).toBe(true);
    expect(canIncrementScore({ home: 30, away: 29 }, 'away')).toBe(false);
  });

  it('blocks Set 3 after a 2:0 decision', () => {
    expect(
      isThirdSetAllowed([
        { home: 21, away: 15 },
        { home: 21, away: 18 },
      ]),
    ).toBe(false);
    expect(
      isThirdSetAllowed([
        { home: 21, away: 15 },
        { home: 18, away: 21 },
      ]),
    ).toBe(true);

    const validation = validateDisciplineSets(
      [
        { home: 21, away: 15 },
        { home: 21, away: 18 },
        { home: 5, away: 3 },
      ],
      'completed',
    );
    expect(validation.valid).toBe(false);
    expect(validation.errors.some((e) => e.includes('3. Satz'))).toBe(true);
  });
});

describe('Special outcomes (walkover, double walkover, retirement)', () => {
  const base: DisciplineMatch = {
    code: '1HE',
    homePlayers: ['Lukas Weber'],
    awayPlayers: ['Tom Schneider'],
    sets: [],
    outcome: 'pending',
  };

  it('evaluates home_walkover_win as 1:0, 2:0 sets, 42:0 points', () => {
    const ev = evaluateDiscipline({ ...base, outcome: 'home_walkover_win' });
    expect(ev.matchPoints).toEqual([1, 0]);
    expect(ev.setsWon).toEqual([2, 0]);
    expect(ev.points).toEqual([42, 0]);
    expect(ev.isDecided).toBe(true);
  });

  it('evaluates away_walkover_win as 0:1, 0:2 sets, 0:42 points', () => {
    const ev = evaluateDiscipline({ ...base, outcome: 'away_walkover_win' });
    expect(ev.matchPoints).toEqual([0, 1]);
    expect(ev.setsWon).toEqual([0, 2]);
    expect(ev.points).toEqual([0, 42]);
    expect(ev.isDecided).toBe(true);
  });

  it('evaluates double_walkover as 0:0, 0:0 sets, 0:0 points', () => {
    const ev = evaluateDiscipline({ ...base, outcome: 'double_walkover' });
    expect(ev.matchPoints).toEqual([0, 0]);
    expect(ev.setsWon).toEqual([0, 0]);
    expect(ev.points).toEqual([0, 0]);
    expect(ev.isDecided).toBe(true);
    expect(ev.winner).toBeNull();
  });

  it('preserves partial sets and completes winner sets on home_retired and away_retired', () => {
    const ev = evaluateDiscipline({
      ...base,
      outcome: 'home_retired',
      sets: [
        { home: 21, away: 19 },
        { home: 11, away: 14 },
      ],
    });
    expect(ev.matchPoints).toEqual([0, 1]);
    expect(ev.setsWon).toEqual([1, 2]);
    // Set 1: 21:19, Set 2 completed to 11:21, Set 3 unplayed 0:21 -> 32:61
    expect(ev.points).toEqual([32, 61]);
    expect(ev.displaySets).toEqual(['21:19', '11:14 Aufg.', '0:21']);
    expect(ev.isDecided).toBe(true);

    const awayRet = evaluateDiscipline({
      ...base,
      outcome: 'away_retired',
      sets: [{ home: 10, away: 8 }],
    });
    expect(awayRet.matchPoints).toEqual([1, 0]);
    expect(awayRet.setsWon).toEqual([2, 0]);
    // Set 1 completed to 21:8, Set 2 unplayed 21:0 -> 42:8
    expect(awayRet.points).toEqual([42, 8]);
    expect(awayRet.displaySets).toEqual(['10:8 Aufg.', '21:0']);
    expect(awayRet.officialCompletionNote).toBe('Aufgabe Gast');
  });

  it('creates 8 canonical empty disciplines with correct singles/doubles slots', () => {
    const list = createEmptyDisciplines();
    expect(list.map((d) => d.code)).toEqual([
      '1HD',
      '2HD',
      'DD',
      '1HE',
      '2HE',
      '3HE',
      'DE',
      'GD',
    ]);
    expect(list.find((d) => d.code === '1HD')?.homePlayers).toHaveLength(2);
    expect(list.find((d) => d.code === '1HE')?.homePlayers).toHaveLength(1);
    expect(list.every((d) => d.outcome === 'pending')).toBe(true);
  });

  it('detects duplicate player names case-insensitively', () => {
    expect(findDuplicatePlayers(['Lukas Weber', 'lukas weber'])).toEqual([
      'lukas weber',
    ]);
    expect(findDuplicatePlayers(['Lukas Weber', 'David Schmidt'])).toEqual([]);
  });

  it('rejects impossible retirement after 2:0 win and fills displaySets on empty retirement', () => {
    const impossible = {
      ...base,
      outcome: 'home_retired' as const,
      sets: [
        { home: 21, away: 15 },
        { home: 21, away: 18 },
      ],
    };
    const v = validateDisciplineSets(impossible.sets, impossible.outcome);
    expect(v.valid).toBe(false);
    const ev = evaluateDiscipline(impossible);
    expect(ev.isDecided).toBe(false);
    expect(ev.setsWon).toEqual([0, 0]);
    expect(ev.points).toEqual([0, 0]);

    const emptyRet = evaluateDiscipline({
      ...base,
      outcome: 'home_retired',
      sets: [],
    });
    expect(emptyRet.isDecided).toBe(true);
    expect(emptyRet.winner).toBe('away');
    expect(emptyRet.setsWon).toEqual([0, 2]);
    expect(emptyRet.displaySets).toEqual(['0:21', '0:21']);
  });

  it('never leaks points or awards win on completed match with invalid middle set or unfinished set', () => {
    const badMiddle = evaluateDiscipline({
      ...base,
      outcome: 'completed',
      sets: [
        { home: 21, away: 15 },
        { home: 30, away: 20 },
        { home: 21, away: 10 },
      ],
    });
    expect(badMiddle.isDecided).toBe(false);
    expect(badMiddle.winner).toBeNull();
    expect(badMiddle.setsWon).toEqual([0, 0]);
    expect(badMiddle.points).toEqual([0, 0]);

    const unfinished = evaluateDiscipline({
      ...base,
      outcome: 'completed',
      sets: [
        { home: 21, away: 15 },
        { home: 10, away: 5 },
      ],
    });
    expect(unfinished.isDecided).toBe(false);
    expect(unfinished.winner).toBeNull();
    expect(unfinished.points).toEqual([0, 0]);
  });
});

describe('Sets of the match report, which stand next to the totals', () => {
  const SCORES = sets('0:0', '5:3', '11:20', '20:20', '21:0', '21:19', '19:21', '25:23', '29:30');
  const LISTS: SetScore[][] = [
    [],
    ...SCORES.map((a) => [a]),
    ...SCORES.flatMap((a) => SCORES.map((b) => [a, b])),
    ...SCORES.flatMap((a) => SCORES.flatMap((b) => SCORES.map((c) => [a, b, c]))),
  ];
  const single = (played: SetScore[], outcome: DisciplineMatch['outcome']) =>
    evaluateDiscipline({
      code: '1HE',
      homePlayers: ['Lukas Weber'],
      awayPlayers: ['Paul Gast'],
      sets: played,
      outcome,
    });
  const count = (list: SetScore[], value: (s: SetScore) => [number, number]) =>
    list.map(value).reduce((a, b) => [a[0] + b[0], a[1] + b[1]], [0, 0]);

  it.each([
    'live',
    'completed',
    'home_retired',
    'away_retired',
    'home_walkover_win',
    'away_walkover_win',
    'double_walkover',
  ] as const)('add up to the points and sets that count (%s)', (outcome) => {
    const allowed = LISTS.filter((l) => validateDisciplineSets(l, outcome).valid);
    expect(allowed.length).toBeGreaterThan(5);
    for (const played of allowed) {
      const ev = single(played, outcome);
      const text = JSON.stringify(played);
      expect(count(ev.officialSets, (s) => [s.home, s.away]), text).toEqual(ev.points);
      if (!ev.isDecided) continue;
      expect(
        count(ev.officialSets, (s) => [Number(s.home > s.away), Number(s.away > s.home)]),
        text,
      ).toEqual(ev.setsWon);
      if (ev.winner) expect(Math.max(...ev.setsWon), text).toBe(2);
    }
  });

  it('fill an interrupted set up to a score that is possible in badminton', () => {
    for (let points = 0; points <= 29; points++) {
      // The home side gives up although it leads by one point
      const played = [{ home: points, away: Math.max(points - 1, 0) }];
      const [first] = single(played, 'home_retired').officialSets;
      expect(first?.home, `${points} points`).toBe(points);
      expect(getSetWinner(first!), `${points} points`).toBe('away');
    }
    expect(single(sets('21:15', '29:29'), 'away_retired').officialSets[1]).toEqual({
      home: 30,
      away: 29,
      credited: true,
    });
  });
});
