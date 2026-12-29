import {
  getDisciplineOrderForTie,
  type DisciplineMatch,
  type DisciplineOutcome,
  type Tie,
} from '../types/domain';
import { summarizeTie } from './aggregation';
import { evaluateDiscipline } from './scoring';

const OTHER_SIDE = {
  home_walkover_win: 'away_walkover_win',
  away_walkover_win: 'home_walkover_win',
  home_retired: 'away_retired',
  away_retired: 'home_retired',
} as const;

function mirrorOutcome(outcome: DisciplineOutcome): DisciplineOutcome {
  return outcome in OTHER_SIDE
    ? OTHER_SIDE[outcome as keyof typeof OTHER_SIDE]
    : outcome;
}

function toMs(iso: string | undefined): number {
  const ms = new Date(iso ?? '').getTime();
  return Number.isFinite(ms) ? ms : 0;
}

const isSame = (a: unknown, b: unknown) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

const findByCode = (tie: Tie | undefined, code: DisciplineMatch['code']) =>
  tie?.disciplines.find((d) => d.code === code);

/**
 * The home right can change after a captain entered players. The entry then
 * changes sides, too, so that nobody plays for the other club.
 */
function onOfficialSides(official: Tie, entered: Tie): Tie {
  if (entered.isHome === official.isHome) return entered;
  const { tieWalkover } = entered;
  return {
    ...entered,
    isHome: official.isHome,
    tieWalkover: tieWalkover ? OTHER_SIDE[tieWalkover] : tieWalkover,
    disciplines: entered.disciplines.map((d) => ({
      ...d,
      homePlayers: d.awayPlayers,
      awayPlayers: d.homePlayers,
      sets: d.sets.map((s) => ({ home: s.away, away: s.home })),
      outcome: mirrorOutcome(d.outcome),
    })),
  };
}

const emptied = (d: DisciplineMatch): DisciplineMatch => ({
  code: d.code,
  homePlayers: d.homePlayers.map(() => ''),
  awayPlayers: d.awayPlayers.map(() => ''),
  sets: [],
  outcome: 'pending',
});

/** 2 = has a result, 1 = has names or points, 0 = empty */
function contentRank(d: DisciplineMatch): 0 | 1 | 2 {
  if (evaluateDiscipline(d).isDecided) return 2;
  const hasNames = [...d.homePlayers, ...d.awayPlayers].some((p) => p.trim());
  return hasNames || d.sets.length > 0 ? 1 : 0;
}

/**
 * The official result stays on the screen. The entry adds what the official data
 * does not have, for example the names when there is only a total.
 *
 * A discipline that the captain changed after the official result is a
 * correction. The new total counts as soon as the scorecard is complete again.
 */
function addToOfficialResult(official: Tie, own: Tie): Tie {
  const result = summarizeTie(official);
  const resultTime = toMs(official.updatedAt);
  const hasOnlyTeamResult = Boolean(official.tieWalkover);
  const cardGivesTotal = !hasOnlyTeamResult && !result.usesHeadlineFallback;

  let isCorrected = false;
  let isWhole = true;
  const order = getDisciplineOrderForTie([
    ...official.disciplines,
    ...own.disciplines,
  ]);
  const disciplines = order.flatMap((code) => {
    const theirs = findByCode(official, code);
    const mine = findByCode(own, code);
    const isLater = toMs(mine?.updatedAt) > resultTime;
    isCorrected ||= isLater;

    let shown = theirs ?? mine;
    if (mine && theirs) {
      if (isLater) shown = mine;
      else if (hasOnlyTeamResult) shown = theirs;
      else if (contentRank(mine) > contentRank(theirs)) shown = mine;
      else if (mine.note && !theirs.note) shown = { ...theirs, note: mine.note };
    }
    // A discipline that nobody played is open in the official scorecard, too
    const isOpenInBoth =
      cardGivesTotal && theirs && !evaluateDiscipline(theirs).isDecided;
    isWhole &&=
      Boolean(isOpenInBoth) ||
      (shown !== undefined && evaluateDiscipline(shown).isDecided);
    return shown ? [shown] : [];
  });

  if (disciplines.every((d) => official.disciplines.includes(d))) {
    return official;
  }
  const ownTotalCounts = isCorrected && isWhole;
  return {
    ...official,
    disciplines,
    tieWalkover: ownTotalCounts ? null : official.tieWalkover,
    officialHeadlineScore: ownTotalCounts
      ? undefined
      : { home: result.homeMatches, away: result.awayMatches },
    revision: Math.max(official.revision, own.revision),
    ...(isCorrected ? { lockedByCaptain: true } : {}),
  };
}

/**
 * Puts the entry of a captain and the official match from the synced JSON files
 * together to the match that the app shows.
 *
 * - A cancellation or an official result is never hidden. The captain can correct
 *   single disciplines after the official result.
 * - Without an official result the entry always counts, also when the official
 *   schedule changed after it.
 * - Date, hall and team names always come from the official schedule.
 */
export function reconcileTie(official: Tie, entered: Tie): Tie {
  if (official.status === 'cancelled') return official;
  const own = onOfficialSides(official, entered);
  if (summarizeTie(official).winner !== 'pending') {
    return addToOfficialResult(official, own);
  }

  // Only "Live" and "Beendet" come from a captain. "Verlegt" ends as soon as the
  // official schedule has the new date.
  const wasMoved = own.scheduledAt !== official.scheduledAt;
  const keepsStatus =
    own.status === 'live' ||
    own.status === 'completed' ||
    (own.status === 'postponed' && !wasMoved);
  return {
    ...own,
    matchday: official.matchday,
    scheduledAt: official.scheduledAt,
    homeTeamName: official.homeTeamName,
    awayTeamName: official.awayTeamName,
    opponentName: official.opponentName,
    venueId: official.venueId,
    status: keepsStatus ? own.status : official.status,
    officialHeadlineScore: official.officialHeadlineScore,
    revision: Math.max(official.revision, own.revision),
  };
}

/** What a person can change in a match, apart from the disciplines. */
const OWN_FIELDS = [
  'status',
  'tieWalkover',
  'guestLineupToken',
  'guestLineupEnabled',
] as const satisfies readonly (keyof Tie)[];

/** The parts of a discipline that change on their own. Sets and outcome belong together. */
const DISCIPLINE_PARTS = [
  ['homePlayers'],
  ['awayPlayers'],
  ['sets', 'outcome'],
  ['court'],
  ['note'],
  ['updatedAt'],
] as const satisfies readonly (readonly (keyof DisciplineMatch)[])[];

function pickChanges<T extends object>(
  before: T,
  after: T,
  parts: readonly (readonly (keyof T)[])[],
): Partial<T> | null {
  const changed = parts
    .filter((keys) => keys.some((key) => !isSame(before[key], after[key])))
    .flat();
  if (changed.length === 0) return null;
  return Object.fromEntries(
    changed.map((key) => [key, after[key]]),
  ) as Partial<T>;
}

/**
 * The entry to store after a save: everything that is stored already, plus what
 * the person changed. So two tabs or two phones do not delete the entries of
 * each other, and a save never removes names that the screen does not show.
 *
 * `before` is the last state on the screen, `after` the match that the page wants
 * to save. The caller sets the revision, the time and the source.
 */
export function mergeEdit({
  official,
  stored,
  before,
  after,
}: {
  official?: Tie;
  stored?: Tie;
  before?: Tie;
  after: Tie;
}): Tie {
  const onOfficial = (match: Tie) =>
    stored ? reconcileTie(match, stored) : match;
  const current = official ? onOfficial(official) : (stored ?? after);
  // An official result never becomes an own entry: it must disappear when
  // turnier.de takes it back
  const own = official
    ? onOfficial({
        ...official,
        status: 'scheduled',
        tieWalkover: null,
        officialHeadlineScore: undefined,
        disciplines: [],
      })
    : current;
  const base = before ?? current;

  const codes = new Set(
    [after, current, own].flatMap((t) => t.disciplines.map((d) => d.code)),
  );
  const disciplines = [...codes].map((code) => {
    const next = findByCode(after, code);
    const mine = findByCode(own, code);
    const shown = (findByCode(current, code) ?? next ?? mine)!;
    // The page fills missing disciplines with empty ones. That is no change.
    const known = findByCode(base, code) ?? emptied(shown);
    const change = next && pickChanges(known, next, DISCIPLINE_PARTS);
    return change ? { ...shown, ...change } : (mine ?? emptied(shown));
  });

  return {
    ...own,
    ...pickChanges(
      base,
      after,
      OWN_FIELDS.map((key) => [key]),
    ),
    disciplines,
  };
}
