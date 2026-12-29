import { summarizeTie } from '../domain/aggregation';
import { getBerlinDateKey } from '../domain/timezone';
import { isAwaitingResult } from '../domain/tieStatus';
import type { Team, Tie, TieSummary, Venue } from '../types/domain';

/**
 * What a reader must see at a glance:
 * - `live`       digits, yellow court lines
 * - `played`     digits, the loser in grey
 * - `soon`       day and month, or the time
 * - `waiting`    started, but no result yet (up to 4 hours)
 * - `open`       time is over, the result is missing: "Offen" (digits when some games are known)
 * - `postponed`  "Verlegt"
 * - `cancelled`  "Abgesagt": no card hangs on the board
 */
export type TieState =
  | 'live'
  | 'played'
  | 'soon'
  | 'waiting'
  | 'open'
  | 'postponed'
  | 'cancelled';

export interface TieSide {
  side: 'home' | 'guest';
  isBvm: boolean;
  /** Name as in the league, for example "1. BV Mülheim 7" */
  name: string;
  /** Short name for lists: "BVM 7". Other clubs keep their full name. */
  label: string;
  matches: number;
  sets: number;
  points: number;
  /** This side lost a finished match */
  lost: boolean;
}

export type TieResult = 'Sieg' | 'Unentschieden' | 'Niederlage';

export interface TieView {
  tie: Tie;
  team: Team | undefined;
  state: TieState;
  home: TieSide;
  guest: TieSide;
  bvm: TieSide;
  opponent: TieSide;
  /** Result from the view of the BVM team, `null` without a final result */
  result: TieResult | null;
  when: DateParts;
  summary: TieSummary;
}

export interface DateParts {
  /** "2026-12-19" in Berlin time */
  key: string;
  /** "19" */
  day: string;
  /** "Dez" */
  month: string;
  /** "Sa" */
  weekday: string;
  /** "Samstag" */
  weekdayLong: string;
  /** "17:00" */
  time: string;
  /** "Sa 19.12." */
  short: string;
  /** "Samstag, 19. Dezember" */
  long: string;
  /** "Samstag, 19. Dezember 2026" */
  full: string;
}

const MONTHS = [
  'Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun',
  'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez',
] as const;

const TIME_ZONE = 'Europe/Berlin';

const longDate = new Intl.DateTimeFormat('de-DE', {
  timeZone: TIME_ZONE,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

const clock = new Intl.DateTimeFormat('de-DE', {
  timeZone: TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/** Splits a date into the texts for cards and lines. Accepts "2026-12-19" too. */
export function getDateParts(isoOrKey: string): DateParts {
  const isKey = /^\d{4}-\d{2}-\d{2}$/.test(isoOrKey);
  const date = new Date(isKey ? `${isoOrKey}T12:00:00Z` : isoOrKey);
  if (Number.isNaN(date.getTime())) {
    return {
      key: '', day: '?', month: '', weekday: '', weekdayLong: '',
      time: '', short: 'Termin offen', long: 'Termin offen', full: 'Termin offen',
    };
  }
  const key = getBerlinDateKey(date);
  const [year = '', monthNo = '1', dayNo = '1'] = key.split('-');
  const day = String(Number(dayNo));
  const full = longDate.format(date);
  const weekdayLong = full.split(',')[0] ?? '';
  const weekday = weekdayLong.slice(0, 2);
  return {
    key,
    day,
    month: MONTHS[Number(monthNo) - 1] ?? '',
    weekday,
    weekdayLong,
    time: isKey ? '' : clock.format(date),
    short: `${weekday} ${day}.${Number(monthNo)}.`,
    long: full.replace(new RegExp(`\\s${year}$`), ''),
    full,
  };
}

/**
 * The captain starts a match with the button "Live". On the day of the match it
 * also runs as soon as one game has a result: the button is easy to forget.
 */
export function isRunning(tie: Tie, nowMs: number = Date.now()): boolean {
  if (tie.status !== 'scheduled') return tie.status === 'live';
  const { winner, decidedDisciplines } = summarizeTie(tie);
  return (
    winner === 'pending' &&
    decidedDisciplines > 0 &&
    !isAwaitingResult(tie, nowMs) &&
    getBerlinDateKey(tie.scheduledAt) <= getBerlinDateKey(new Date(nowMs))
  );
}

function getTieState(tie: Tie, summary: TieSummary, nowMs: number): TieState {
  if (tie.status === 'cancelled') return 'cancelled';
  if (isRunning(tie, nowMs)) return 'live';
  if (summary.winner !== 'pending') return 'played';
  if (tie.status === 'postponed') return 'postponed';
  if (tie.status === 'completed' || isAwaitingResult(tie, nowMs)) return 'open';
  return new Date(tie.scheduledAt).getTime() <= nowMs ? 'waiting' : 'soon';
}

/** The digits of the match are known: all of them, or those of the first games. */
export function hasDigits({ state, summary }: TieView): boolean {
  return (
    state === 'live' ||
    state === 'played' ||
    (state === 'open' && summary.decidedDisciplines > 0)
  );
}

const RESULT_WORDS: Record<TieSummary['bvmOutcome'], TieResult | null> = {
  win: 'Sieg',
  draw: 'Unentschieden',
  loss: 'Niederlage',
  pending: null,
};

/** Turns a match of the engine into everything that a board or a row shows. */
export function getTieView(
  tie: Tie,
  team: Team | undefined,
  nowMs: number = Date.now(),
): TieView {
  const summary = summarizeTie(tie);
  const state = getTieState(tie, summary, nowMs);
  const bvmLabel = team?.shortName ?? (tie.isHome ? tie.homeTeamName : tie.awayTeamName);

  const home: TieSide = {
    side: 'home',
    isBvm: tie.isHome,
    name: tie.homeTeamName,
    label: tie.isHome ? bvmLabel : tie.homeTeamName,
    matches: summary.homeMatches,
    sets: summary.homeSets,
    points: summary.homePoints,
    lost: state === 'played' && summary.winner === 'away',
  };
  const guest: TieSide = {
    side: 'guest',
    isBvm: !tie.isHome,
    name: tie.awayTeamName,
    label: tie.isHome ? tie.awayTeamName : bvmLabel,
    matches: summary.awayMatches,
    sets: summary.awaySets,
    points: summary.awayPoints,
    lost: state === 'played' && summary.winner === 'home',
  };

  return {
    tie,
    team,
    state,
    home,
    guest,
    bvm: tie.isHome ? home : guest,
    opponent: tie.isHome ? guest : home,
    result: state === 'played' ? RESULT_WORDS[summary.bvmOutcome] : null,
    when: getDateParts(tie.scheduledAt),
    summary,
  };
}

/** The word for the state of a match, from the view of the BVM team. */
export function getStateWord(view: TieView): string {
  switch (view.state) {
    case 'live':
      return 'Live';
    case 'played':
      return view.result ?? 'Beendet';
    case 'waiting':
      return 'Noch kein Ergebnis';
    case 'open':
      return 'Offen';
    case 'postponed':
      return 'Verlegt';
    case 'cancelled':
      return 'Abgesagt';
    case 'soon':
      return view.bvm.side === 'home' ? 'Heimspiel' : 'Auswärtsspiel';
  }
}

/**
 * The heading of the big board for one team. The time of the next match stands
 * here, so a small phone shows it without scrolling.
 */
export function getBoardTitle(view: TieView, isToday: boolean): string {
  switch (view.state) {
    case 'live':
      return 'Jetzt';
    case 'waiting':
      return 'Heute';
    case 'played':
    case 'open':
      return 'Letztes Spiel';
    case 'soon':
      return isToday
        ? 'Nächstes Spiel: heute'
        : `Nächstes Spiel: ${view.when.weekday}\u00a0${view.when.time}\u00a0Uhr`;
    case 'postponed':
    case 'cancelled':
      return 'Nächstes Spiel';
  }
}

/** One sentence for screen readers and for the label of a link. */
export function describeTie(view: TieView): string {
  const names = `${view.home.name} gegen ${view.guest.name}`;
  const when = `${view.when.full}${view.when.time ? `, ${view.when.time} Uhr` : ''}`;
  if (hasDigits(view)) {
    const score = `${view.home.matches} zu ${view.guest.matches}`;
    return `${names}, ${score}, ${getStateWord(view)}, ${when}`;
  }
  return `${names}, ${getStateWord(view)}, ${when}`;
}

/** Short words of the league, written out: "SpH" = Sporthalle, "TH" = Turnhalle. */
export function getHallName(venue: Venue): string {
  const name = venue.name
    .replace(/\bSpH\b\.?/g, 'Sporthalle')
    .replace(/\bTH\b\.?/g, 'Turnhalle')
    .replace(/\ba\.d\.\s*/g, 'an der ')
    .replace(/Städt\.\s*/g, 'Städtisches ')
    .replace(/Gymn\./g, 'Gymnasium')
    .replace(/-RS\b/g, '-Realschule')
    .replace(/\s{2,}/g, ' ')
    .trim();
  // Three halls have only the name "Sporthalle": the street tells which one
  return name === 'Sporthalle' && venue.street
    ? `Sporthalle ${venue.street}`
    : name;
}

/**
 * Splits "U15 Bezirksliga Nord 1" into the name and the group ("Nord 1"). Narrow
 * places show only the name.
 */
export function splitLeague(division: string): { name: string; group: string } {
  const match = /^(.*?)\s+((?:Nord|Süd|West|Ost)(?:\s+\d+)?)$/.exec(division);
  return match
    ? { name: match[1] ?? division, group: match[2] ?? '' }
    : { name: division, group: '' };
}

/** "1 Spiel", "3 Spiele" */
export function countText(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** "2 Siege, 1 Unentschieden, 3 Niederlagen" without the empty parts */
export function getRecordText(wins: number, draws: number, losses: number): string {
  return [
    wins > 0 && countText(wins, 'Sieg', 'Siege'),
    draws > 0 && `${draws} Unentschieden`,
    losses > 0 && countText(losses, 'Niederlage', 'Niederlagen'),
  ]
    .filter(Boolean)
    .join(', ');
}

/** "in 12 Tagen", "morgen", "in 3 Stunden", "in 25 Minuten" */
export function getCountdownText(iso: string, nowMs: number): string {
  const target = new Date(iso).getTime();
  const diff = target - nowMs;
  if (Number.isNaN(target)) return '';
  if (diff <= 0) return 'jetzt';

  const minutes = Math.ceil(diff / 60_000);
  if (minutes < 60) return `in ${minutes} ${minutes === 1 ? 'Minute' : 'Minuten'}`;

  const dayMs = 86_400_000;
  const dayNumber = (ms: number) =>
    Math.round(Date.parse(`${getBerlinDateKey(new Date(ms))}T00:00:00Z`) / dayMs);
  const days = dayNumber(target) - dayNumber(nowMs);
  if (days === 1) return 'morgen';
  if (days > 1) return `in ${days} Tagen`;

  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const hourText = `${hours} ${hours === 1 ? 'Stunde' : 'Stunden'}`;
  return rest === 0 ? `in ${hourText}` : `in ${hourText} ${rest} Minuten`;
}
