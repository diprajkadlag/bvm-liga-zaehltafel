import {
  evaluateDiscipline,
  getSetWinner,
  getWinnerFromSets,
  validateDisciplineSets,
  validateSetScore,
} from '../../domain/scoring';
import type { DisciplineMatch, DisciplineOutcome, SetScore } from '../../types/domain';

export type Side = 'home' | 'away';

/** The names of both sides as a person says them: "BVM 7", "Homberger TV 2" */
export type SideNames = Record<Side, string>;

/** Who made each point of a set, in order. It tells who serves now. */
export type PointLog = Side[][];

export const SIDES: readonly Side[] = ['home', 'away'];
export const otherSide = (side: Side): Side => (side === 'home' ? 'away' : 'home');

const EMPTY_SET: SetScore = { home: 0, away: 0 };

export function getSet(sets: SetScore[], index: number): SetScore {
  return sets[index] ?? EMPTY_SET;
}

export const isEmptySet = (set: SetScore): boolean => set.home === 0 && set.away === 0;

export function isWalkover(outcome: DisciplineOutcome): boolean {
  return (
    outcome === 'home_walkover_win' ||
    outcome === 'away_walkover_win' ||
    outcome === 'double_walkover'
  );
}

export function isRetired(outcome: DisciplineOutcome): boolean {
  return outcome === 'home_retired' || outcome === 'away_retired';
}

/** How many sets each side has won, up to and without the set at `end` */
export function countSets(sets: SetScore[], end = 3): Record<Side, number> {
  const won = { home: 0, away: 0 };
  for (const set of sets.slice(0, end)) {
    const winner = getSetWinner(set);
    if (winner) won[winner] += 1;
  }
  return won;
}

/**
 * Who serves, and from which side of the court. The winner of a rally serves
 * next. The winner of a set begins the next one. With an even number of points
 * the serve comes from the right, with an odd number from the left.
 */
export function getServe(
  sets: SetScore[],
  log: PointLog,
  setIndex: number,
): { side: Side; from: 'rechts' | 'links' } | null {
  const set = getSet(sets, setIndex);
  if (getSetWinner(set)) return null;
  let side: Side | null = null;
  if (isEmptySet(set)) {
    side = setIndex > 0 ? getSetWinner(getSet(sets, setIndex - 1)) : null;
  } else {
    const points = log[setIndex] ?? [];
    const home = points.filter((point) => point === 'home').length;
    // Another phone or a typed number changed the score: nobody knows any more
    if (home === set.home && points.length - home === set.away) {
      side = points.at(-1) ?? null;
    }
  }
  return side && { side, from: set[side] % 2 === 0 ? 'rechts' : 'links' };
}

export interface Call {
  title: string;
  text?: string;
  /** True at 11 points in the 3rd set: highlight the swap-sides button */
  promptSwap?: boolean;
}

/** What an umpire would call now, in one line and one short sentence. */
export function getCall(
  match: Pick<DisciplineMatch, 'sets' | 'outcome'>,
  setIndex: number,
  names: SideNames,
  lastPoint: Side | null,
): Call {
  const { sets, outcome } = match;
  switch (outcome) {
    case 'home_walkover_win':
      return {
        title: `${names.away} tritt nicht an`,
        text: `Das Spiel zählt 21:0, 21:0 für ${names.home}.`,
      };
    case 'away_walkover_win':
      return {
        title: `${names.home} tritt nicht an`,
        text: `Das Spiel zählt 0:21, 0:21 für ${names.away}.`,
      };
    case 'double_walkover':
      return { title: 'Beide treten nicht an', text: 'Das Spiel zählt 0:0.' };
    case 'home_retired':
    case 'away_retired': {
      const loser = outcome === 'home_retired' ? 'home' : 'away';
      return {
        title: `${names[loser]} gibt auf`,
        text: `${names[otherSide(loser)]} gewinnt. Die Punkte bis hier bleiben stehen.`,
      };
    }
    default:
  }

  const winner = getWinnerFromSets(sets);
  if (winner) {
    const won = countSets(sets);
    return {
      title: `${names[winner]} gewinnt ${won[winner]}:${won[otherSide(winner)]}`,
      text: sets.map((s) => `${s.home}:${s.away}`).join(', '),
    };
  }

  const set = getSet(sets, setIndex);
  const { home, away } = set;
  const setNumber = setIndex + 1;
  const setWinner = getSetWinner(set);
  if (setWinner) {
    const result = `${home}:${away} für ${names[setWinner]}.`;
    return {
      title: `Satz ${setNumber} ist beendet`,
      text:
        setIndex === 1
          ? `${result} Es steht 1:1, der dritte Satz entscheidet.`
          : `${result} Die Seiten wechseln.`,
    };
  }

  if (isEmptySet(set)) {
    const texts = [
      'Tippe auf die Seite, die den Punkt macht.',
      'Wer den ersten Satz gewonnen hat, schlägt auf.',
      'Bei 11 Punkten wechseln die Seiten.',
    ];
    return { title: `Satz ${setNumber}`, text: texts[setIndex] };
  }

  if (home === 29 && away === 29) {
    return { title: 'Der nächste Punkt entscheidet', text: 'Bei 30 ist der Satz zu Ende.' };
  }
  const canEnd = SIDES.find(
    (side) => getSetWinner({ ...set, [side]: set[side] + 1 }) === side,
  );
  if (canEnd) {
    const isLastSet = countSets(sets, setIndex)[canEnd] === 1;
    return { title: `${isLastSet ? 'Spielball' : 'Satzball'} für ${names[canEnd]}` };
  }
  if (home === away && home >= 20) {
    return {
      title: 'Verlängerung',
      text: 'Jetzt gewinnt, wer 2 Punkte Vorsprung hat, spätestens bei 30.',
    };
  }
  const leader: Side = home > away ? 'home' : 'away';
  if (Math.max(home, away) === 11 && Math.min(home, away) < 11 && lastPoint === leader) {
    return setIndex === 2
      ? {
          title: 'Seitenwechsel bei 11',
          text: 'Die Seiten wechseln, dazu höchstens 1 Minute Pause.',
          promptSwap: true,
        }
      : { title: 'Pause bei 11', text: 'Höchstens 1 Minute.' };
  }
  return { title: `Satz ${setNumber} läuft` };
}

/** Why the app cannot save these sets, or `null` when all is well. */
export function explainSets(sets: SetScore[], outcome: DisciplineOutcome): string | null {
  const check = validateDisciplineSets(sets, outcome);
  if (check.valid) return null;
  const index = check.setResults.findIndex((result) => !result.valid);
  if (index >= 0) {
    const set = getSet(sets, index);
    const score = `${set.home}:${set.away}`;
    if (index === 2 && getWinnerFromSets(sets.slice(0, 2))) {
      return 'Nach 2:0 gibt es keinen dritten Satz.';
    }
    if (validateSetScore(set, 'live').valid) {
      return `Satz ${index + 1} ist bei ${score} noch nicht zu Ende.`;
    }
    return Math.max(set.home, set.away) >= 30
      ? `${score} gibt es nicht. Mit 30 Punkten endet ein Satz nur 30:28 oder 30:29.`
      : `${score} gibt es nicht. Nach 20:20 endet der Satz mit 2 Punkten Vorsprung.`;
  }
  if (isRetired(outcome)) {
    return 'Das Spiel war schon entschieden. Dann zählt eine Aufgabe nicht mehr.';
  }
  return check.errors[0] ?? 'Dieses Ergebnis gibt es nicht.';
}

/** The sets as they count for the table, also after a walkover */
export function getOfficialSets(match: DisciplineMatch): SetScore[] {
  return evaluateDiscipline(match).officialSets;
}
