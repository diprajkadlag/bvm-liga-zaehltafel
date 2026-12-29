import {
  DISCIPLINE_META,
  DISCIPLINE_ORDER,
  MINI_DISCIPLINE_ORDER,
  type DisciplineMatch,
  type DisciplineOutcome,
  type ScoringFormat,
  type SetScore,
} from '../types/domain';

export interface SetValidationResult {
  valid: boolean;
  isFinished: boolean;
  winner: 'home' | 'away' | null;
  error?: string;
}

export interface DisciplineValidationResult {
  valid: boolean;
  errors: string[];
  setResults: SetValidationResult[];
  canPlayThirdSet: boolean;
}

export interface OfficialSet extends SetScore {
  /** True when the points were not all played, but awarded (walkover, retirement). */
  credited: boolean;
}

export interface DisciplineEvaluation {
  matchPoints: [number, number];
  setsWon: [number, number];
  points: [number, number];
  isDecided: boolean;
  isLive: boolean;
  winner: 'home' | 'away' | null;
  displaySets: string[];
  /** The sets with the points that count for the table. Their sum equals `points`. */
  officialSets: OfficialSet[];
  officialCompletionNote?: string;
}

function isIntInRange(value: number, min: number, max: number): boolean {
  return Number.isInteger(value) && value >= min && value <= max;
}

/**
 * Returns the winner of a single standard 21-point rally-point badminton set,
 * or null if the set is unfinished or invalid.
 *
 * Official win conditions:
 * - Standard: 21 with opponent <= 19 (e.g. 21:0 .. 21:19)
 * - Deuce / overtime: 22..29 with exact 2-point lead (e.g. 22:20 .. 29:27)
 * - Sudden-death cap: 30:28 OR 30:29 (30:28 occurs after 28:28 -> 29:28 -> 30:28)
 */
export function getSetWinner(set: SetScore): 'home' | 'away' | null {
  const { home, away } = set;
  if (!isIntInRange(home, 0, 30) || !isIntInRange(away, 0, 30)) {
    return null;
  }
  const hi = Math.max(home, away);
  const lo = Math.min(home, away);

  const isStandardWin = hi === 21 && lo <= 19;
  const isOvertimeWin = hi >= 22 && hi <= 29 && hi - lo === 2;
  const isCapWin = hi === 30 && (lo === 28 || lo === 29);

  if (!isStandardWin && !isOvertimeWin && !isCapWin) {
    return null;
  }
  return home > away ? 'home' : 'away';
}

/**
 * Validates a single set score either in 'live' (in-progress allowed)
 * or 'final' (must have a legal finished winner) mode.
 */
export function validateSetScore(
  set: SetScore,
  mode: 'live' | 'final',
): SetValidationResult {
  const { home, away } = set;

  if (!Number.isInteger(home) || !Number.isInteger(away)) {
    return {
      valid: false,
      isFinished: false,
      winner: null,
      error: 'Nur ganze Zahlen sind erlaubt.',
    };
  }

  if (home < 0 || away < 0) {
    return {
      valid: false,
      isFinished: false,
      winner: null,
      error: 'Punkte dürfen nicht negativ sein.',
    };
  }

  if (home > 30 || away > 30) {
    return {
      valid: false,
      isFinished: false,
      winner: null,
      error: 'Maximal 30 Punkte pro Satz (Sudden Death bei 29:29).',
    };
  }

  const hi = Math.max(home, away);
  const lo = Math.min(home, away);

  if (hi > 21 && hi < 30 && hi - lo > 2) {
    return {
      valid: false,
      isFinished: false,
      winner: null,
      error: 'Nach 20:20 sind höchstens 2 Punkte Vorsprung möglich.',
    };
  }

  if (hi === 30 && (lo < 28 || lo === 30)) {
    return {
      valid: false,
      isFinished: false,
      winner: null,
      error: 'Bei 30 Punkten hat der Gegner 28 oder 29 Punkte (30:28 oder 30:29).',
    };
  }

  const winner = getSetWinner(set);
  if (winner !== null) {
    return { valid: true, isFinished: true, winner };
  }

  if (mode === 'final') {
    if (hi < 21) {
      return {
        valid: false,
        isFinished: false,
        winner: null,
        error: 'Ein Satz endet frühestens bei 21 Punkten.',
      };
    }
    return {
      valid: false,
      isFinished: false,
      winner: null,
      error: 'Es fehlen 2 Punkte Vorsprung (oder 30:29 / 30:28).',
    };
  }

  return { valid: true, isFinished: false, winner: null };
}

/**
 * Checks whether the live stepper can increment a side's score without
 * exceeding the badminton set-end rules.
 */
export function canIncrementScore(
  set: SetScore,
  side: 'home' | 'away',
): boolean {
  if (getSetWinner(set) !== null) {
    return false;
  }
  const next: SetScore =
    side === 'home'
      ? { home: set.home + 1, away: set.away }
      : { home: set.home, away: set.away + 1 };
  return validateSetScore(next, 'live').valid;
}

/**
 * Checks whether a 3rd set is legally allowed given Sets 1 and 2.
 */
export function isThirdSetAllowed(sets: SetScore[]): boolean {
  if (sets.length < 2) {
    return false;
  }
  const w1 = sets[0] ? getSetWinner(sets[0]) : null;
  const w2 = sets[1] ? getSetWinner(sets[1]) : null;
  if (!w1 || !w2) {
    return false;
  }
  return w1 !== w2;
}

/**
 * Infers whether a discipline's recorded sets already decide the match (best of 3).
 */
export function getWinnerFromSets(sets: SetScore[]): 'home' | 'away' | null {
  let homeWins = 0;
  let awayWins = 0;
  for (let i = 0; i < Math.min(sets.length, 3); i++) {
    const s = sets[i];
    if (!s) continue;
    const w = getSetWinner(s);
    if (w === 'home') homeWins++;
    if (w === 'away') awayWins++;
    if (homeWins === 2) return 'home';
    if (awayWins === 2) return 'away';
  }
  return null;
}

/**
 * Validates all sets of a discipline match according to its outcome.
 */
export function validateDisciplineSets(
  sets: SetScore[],
  outcome: DisciplineOutcome,
): DisciplineValidationResult {
  const errors: string[] = [];

  if (
    outcome === 'home_walkover_win' ||
    outcome === 'away_walkover_win' ||
    outcome === 'double_walkover'
  ) {
    return {
      valid: true,
      errors: [],
      setResults: [],
      canPlayThirdSet: false,
    };
  }

  if (sets.length > 3) {
    errors.push('Es sind maximal 3 Sätze erlaubt.');
  }

  const bounded = sets.slice(0, 3);
  const canPlayThirdSet = isThirdSetAllowed(bounded);
  const setResults: SetValidationResult[] = [];
  let homeWins = 0;
  let awayWins = 0;

  for (let i = 0; i < bounded.length; i++) {
    const current = bounded[i]!;
    if (i === 2 && (homeWins === 2 || awayWins === 2)) {
      const hasPoints = current.home > 0 || current.away > 0;
      if (hasPoints) {
        const msg =
          'Ein 3. Satz ist nach einer 2:0-Entscheidung nicht zulässig.';
        errors.push(msg);
        setResults.push({
          valid: false,
          isFinished: false,
          winner: null,
          error: msg,
        });
      } else {
        setResults.push({ valid: true, isFinished: false, winner: null });
      }
      continue;
    }

    const isLastSet = i === bounded.length - 1;
    const mode: 'live' | 'final' =
      outcome === 'completed'
        ? 'final'
        : outcome === 'home_retired' || outcome === 'away_retired'
          ? isLastSet
            ? 'live'
            : 'final'
          : isLastSet
            ? 'live'
            : 'final';

    const res = validateSetScore(current, mode);
    setResults.push(res);
    if (!res.valid && res.error) {
      errors.push(`Satz ${i + 1}: ${res.error}`);
    }
    if (res.winner === 'home') homeWins++;
    if (res.winner === 'away') awayWins++;
  }

  if (outcome === 'completed') {
    if (bounded.length < 2) {
      errors.push('Für ein beendetes Spiel sind mindestens 2 Sätze nötig.');
    } else if (homeWins !== 2 && awayWins !== 2) {
      errors.push('Ein beendetes Spiel benötigt genau 2 Gewinnsätze.');
    }
  } else if (
    // The other side can have two sets: turnier.de fills them up after a retirement
    (outcome === 'home_retired' && homeWins >= 2) ||
    (outcome === 'away_retired' && awayWins >= 2)
  ) {
    errors.push(
      'Spiel war bereits nach 2 Sätzen entschieden — Aufgabe nicht zulässig.',
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    setResults,
    canPlayThirdSet,
  };
}

/**
 * Evaluates a single discipline match into match points, sets won, rally points,
 * and human-readable German set strings.
 *
 * For retirements (`home_retired` / `away_retired`):
 * - Actual completed sets are preserved verbatim.
 * - An unfinished set in progress credits the retiring side with their scored points
 *   and completes the winner's score to `Math.min(30, Math.max(21, loser + 2))`.
 * - Any remaining unplayed set required to give the winner 2 sets adds `21:0` (or `0:21`).
 */
export function evaluateDiscipline(
  match: DisciplineMatch,
): DisciplineEvaluation {
  if (match.outcome === 'home_walkover_win') {
    return {
      matchPoints: [1, 0],
      setsWon: [2, 0],
      points: [42, 0],
      isDecided: true,
      isLive: false,
      winner: 'home',
      displaySets: ['21:0', '21:0'],
      officialSets: [
        { home: 21, away: 0, credited: true },
        { home: 21, away: 0, credited: true },
      ],
      officialCompletionNote: 'kampflos (Gast nicht angetreten)',
    };
  }

  if (match.outcome === 'away_walkover_win') {
    return {
      matchPoints: [0, 1],
      setsWon: [0, 2],
      points: [0, 42],
      isDecided: true,
      isLive: false,
      winner: 'away',
      displaySets: ['0:21', '0:21'],
      officialSets: [
        { home: 0, away: 21, credited: true },
        { home: 0, away: 21, credited: true },
      ],
      officialCompletionNote: 'kampflos (Heim nicht angetreten)',
    };
  }

  if (match.outcome === 'double_walkover') {
    return {
      matchPoints: [0, 0],
      setsWon: [0, 0],
      points: [0, 0],
      isDecided: true,
      isLive: false,
      winner: null,
      displaySets: [],
      officialSets: [],
      officialCompletionNote: 'beidseitig kampflos',
    };
  }

  if (
    match.outcome === 'home_retired' ||
    match.outcome === 'away_retired'
  ) {
    const winner: 'home' | 'away' =
      match.outcome === 'home_retired' ? 'away' : 'home';
    let homeSets = 0;
    let awaySets = 0;
    let homePoints = 0;
    let awayPoints = 0;
    const displaySets: string[] = [];
    const officialSets: OfficialSet[] = [];

    for (let i = 0; i < Math.min(match.sets.length, 3); i++) {
      const s = match.sets[i];
      if (!s) continue;
      if (homeSets === 2 || awaySets === 2) break;

      const setWinner = getSetWinner(s);
      if (setWinner) {
        homePoints += s.home;
        awayPoints += s.away;
        if (setWinner === 'home') homeSets++;
        else awaySets++;
        displaySets.push(`${s.home}:${s.away}`);
        // turnier.de delivers the last set of a retirement already filled up.
        // Without a second won set the player gave up after this set.
        const isFilledUp =
          i === match.sets.length - 1 &&
          (winner === 'home' ? homeSets : awaySets) === 2;
        officialSets.push({
          home: s.home,
          away: s.away,
          credited:
            setWinner === winner &&
            (isFilledUp || Math.min(s.home, s.away) === 0),
        });
      } else if (s.home > 0 || s.away > 0 || i === match.sets.length - 1) {
        // Incomplete set at time of retirement: preserve retiring side's points
        const loserPts = winner === 'home' ? s.away : s.home;
        const completedWinnerPts = Math.min(30, Math.max(21, loserPts + 2));
        if (winner === 'home') {
          homePoints += completedWinnerPts;
          awayPoints += loserPts;
          homeSets++;
        } else {
          homePoints += loserPts;
          awayPoints += completedWinnerPts;
          awaySets++;
        }
        displaySets.push(`${s.home}:${s.away} Aufg.`);
        officialSets.push({
          home: winner === 'home' ? completedWinnerPts : loserPts,
          away: winner === 'home' ? loserPts : completedWinnerPts,
          credited: true,
        });
        break;
      }
    }

    // Reject impossible retirement where the retiring side already won 2 valid sets
    if (
      (winner === 'away' && homeSets >= 2) ||
      (winner === 'home' && awaySets >= 2)
    ) {
      return {
        matchPoints: [0, 0],
        setsWon: [0, 0],
        points: [0, 0],
        isDecided: false,
        isLive: false,
        winner: null,
        displaySets: [],
        officialSets: [],
      };
    }

    // Add remaining unplayed sets (21:0 / 0:21) so winner holds 2 official sets
    while ((winner === 'home' ? homeSets : awaySets) < 2) {
      if (winner === 'home') {
        homeSets++;
        homePoints += 21;
        displaySets.push('21:0');
        officialSets.push({ home: 21, away: 0, credited: true });
      } else {
        awaySets++;
        awayPoints += 21;
        displaySets.push('0:21');
        officialSets.push({ home: 0, away: 21, credited: true });
      }
    }

    return {
      matchPoints: winner === 'home' ? [1, 0] : [0, 1],
      setsWon: [homeSets, awaySets],
      points: [homePoints, awayPoints],
      isDecided: true,
      isLive: false,
      winner,
      displaySets,
      officialSets,
      officialCompletionNote:
        winner === 'home' ? 'Aufgabe Gast' : 'Aufgabe Heim',
    };
  }

  // Normal pending / live / completed evaluation
  let homeSets = 0;
  let awaySets = 0;
  let homePoints = 0;
  let awayPoints = 0;
  const displaySets: string[] = [];
  const officialSets: OfficialSet[] = [];

  for (let i = 0; i < Math.min(match.sets.length, 3); i++) {
    const s = match.sets[i];
    if (!s) continue;
    // Ignore illegal Set 3 pollution after a 2:0 decision
    if (homeSets === 2 || awaySets === 2) break;

    if (match.outcome === 'completed') {
      const check = validateSetScore(s, 'final');
      if (!check.valid || !check.winner) {
        return {
          matchPoints: [0, 0],
          setsWon: [0, 0],
          points: [0, 0],
          isDecided: false,
          isLive: false,
          winner: null,
          displaySets: [...displaySets, `${s.home}:${s.away}`],
          officialSets: [],
        };
      }
      homePoints += s.home;
      awayPoints += s.away;
      if (check.winner === 'home') homeSets++;
      else awaySets++;
      displaySets.push(`${s.home}:${s.away}`);
      officialSets.push({ home: s.home, away: s.away, credited: false });
      continue;
    }

    const validation = validateSetScore(s, 'live');
    if (!validation.valid) continue;

    homePoints += s.home;
    awayPoints += s.away;
    displaySets.push(`${s.home}:${s.away}`);
    officialSets.push({ home: s.home, away: s.away, credited: false });

    if (validation.winner === 'home') homeSets++;
    if (validation.winner === 'away') awaySets++;
  }

  const winner: 'home' | 'away' | null =
    homeSets === 2 ? 'home' : awaySets === 2 ? 'away' : null;
  const isDecided =
    winner !== null || (match.outcome === 'completed' && winner !== null);
  const isLive = match.outcome === 'live' && !isDecided;

  return {
    matchPoints: winner === 'home' ? [1, 0] : winner === 'away' ? [0, 1] : [0, 0],
    setsWon: [homeSets, awaySets],
    points: [homePoints, awayPoints],
    isDecided,
    isLive,
    winner,
    displaySets,
    officialSets,
  };
}

/**
 * Generates empty disciplines in official BLV-NRW order (8-match standard or
 * 6-match Mini-Mannschaft format).
 */
export function createEmptyDisciplines(
  format: ScoringFormat = 'nrw-8-21',
): DisciplineMatch[] {
  const order = format === 'nrw-6-21' ? MINI_DISCIPLINE_ORDER : DISCIPLINE_ORDER;
  return order.map((code) => {
    const slots = DISCIPLINE_META[code].playerSlots;
    return {
      code,
      homePlayers: Array.from({ length: slots }, () => ''),
      awayPlayers: Array.from({ length: slots }, () => ''),
      sets: [],
      outcome: 'pending',
    };
  });
}

/**
 * Returns duplicate player names (case-insensitive) within a player list,
 * ignoring empty entries.
 */
export function findDuplicatePlayers(players: string[]): string[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const raw of players) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = trimmed.toLocaleLowerCase('de-DE');
    if (seen.has(key)) {
      duplicates.add(trimmed);
    } else {
      seen.add(key);
    }
  }
  return Array.from(duplicates);
}
