import { getCountdownText, type TieView } from '../../design/tieView';
import { formatPlayerName } from '../../domain/privacy';
import { evaluateDiscipline, getSetWinner } from '../../domain/scoring';
import {
  DISCIPLINE_META,
  type DisciplineCode,
  type DisciplineMatch,
  type PlayerNameMode,
} from '../../types/domain';

export type Side = 'home' | 'guest';

/**
 * - `done`    decided: the plate of the winner slides in
 * - `live`    on the court now
 * - `stopped` has points, but nobody won it (yet)
 * - `ahead`   not begun
 */
export type GameState = 'done' | 'live' | 'stopped' | 'ahead';

export interface GameSet {
  home: number;
  guest: number;
  won: Side | null;
  /** Nobody played these points: the rules award them after a walkover */
  credited: boolean;
}

export interface GameView {
  code: DisciplineCode;
  /** "1. HD" */
  label: string;
  /** "1. Herrendoppel" */
  name: string;
  court?: number;
  state: GameState;
  winner: Side | null;
  /** Clear word on the centre line for special states */
  statusWord?: 'Kampflos' | 'Aufgabe' | 'Offen';
  /** Names without the empty places */
  home: string[];
  guest: string[];
  /** "nicht angetreten" or "Aufgabe", on the side it concerns */
  homeNote?: string;
  guestNote?: string;
  /** A remark in the report that says more than the notes above */
  remark?: string;
  /** All finished sets */
  sets: GameSet[];
  /** The set on the court. After a finished set the cards go back to 0. */
  running: { number: number; home: number; guest: number } | null;
}

const NOTES: Partial<Record<DisciplineMatch['outcome'], [string?, string?]>> = {
  home_walkover_win: [undefined, 'nicht angetreten'],
  away_walkover_win: ['nicht angetreten', undefined],
  double_walkover: ['nicht angetreten', 'nicht angetreten'],
  home_retired: ['Aufgabe', undefined],
  away_retired: [undefined, 'Aufgabe'],
};

const WALKOVER_OUTCOMES = new Set<DisciplineMatch['outcome']>([
  'home_walkover_win',
  'away_walkover_win',
  'double_walkover',
]);

const RETIRED_OUTCOMES = new Set<DisciplineMatch['outcome']>([
  'home_retired',
  'away_retired',
]);

/** The import writes these words for each walkover: the notes say them already */
const KNOWN_REMARK = /^(kampflos|aufgabe durch|nicht ausgetragen)/i;

/** Turns a game of the engine into everything that the page shows of it. */
export function getGameView(match: DisciplineMatch, mode: PlayerNameMode): GameView {
  const meta = DISCIPLINE_META[match.code];
  const ev = evaluateDiscipline(match);
  const names = (players: string[]) =>
    players.filter((name) => name.trim() !== '').map((name) => formatPlayerName(name, mode));

  let sets: GameSet[];
  let running: GameView['running'] = null;
  if (ev.isLive) {
    const played = match.sets.map((set) => {
      const winner = getSetWinner(set);
      return {
        home: set.home,
        guest: set.away,
        won: winner === 'away' ? ('guest' as const) : winner,
        credited: false,
      };
    });
    const last = played.at(-1);
    const isOpen = last !== undefined && last.won === null;
    sets = isOpen ? played.slice(0, -1) : played;
    running = {
      number: sets.length + 1,
      home: isOpen ? last.home : 0,
      guest: isOpen ? last.guest : 0,
    };
  } else {
    sets = ev.displaySets.map((text, i) => {
      // "12:8 Aufg." is the set in which a player gave up: nobody won it
      const [home = 0, guest = 0] = text.split(':').map((part) => Number.parseInt(part, 10));
      const gaveUp = /[a-z]/i.test(text);
      return {
        home,
        guest,
        won: gaveUp || home === guest ? null : home > guest ? 'home' : 'guest',
        credited: !gaveUp && (ev.officialSets[i]?.credited ?? false),
      };
    });
  }

  const state: GameState = ev.isLive
    ? 'live'
    : ev.isDecided
      ? 'done'
      : sets.length > 0
        ? 'stopped'
        : 'ahead';

  const statusWord: GameView['statusWord'] = WALKOVER_OUTCOMES.has(match.outcome)
    ? 'Kampflos'
    : RETIRED_OUTCOMES.has(match.outcome)
      ? 'Aufgabe'
      : state === 'ahead'
        ? 'Offen'
        : undefined;

  const [homeNote, guestNote] = NOTES[match.outcome] ?? [];
  const remark = match.note?.trim();
  return {
    code: match.code,
    label: meta.shortLabel,
    name: meta.fullLabel,
    court: match.court,
    state,
    winner: ev.winner === 'away' ? 'guest' : ev.winner,
    statusWord,
    home: names(match.homePlayers),
    guest: names(match.awayPlayers),
    homeNote,
    guestNote,
    remark: remark && !(KNOWN_REMARK.test(remark) && NOTES[match.outcome]) ? remark : undefined,
    sets,
    running,
  };
}

/** Players, points or a walkover: there is something to read in this game */
export function hasContent(game: GameView): boolean {
  return game.state !== 'ahead' || game.home.length > 0 || game.guest.length > 0;
}

const joinNames = (names: string[], emptyWord: string) =>
  names.length > 0 ? names.join(' und ') : emptyWord;

/** One sentence for screen readers: the page shows a game as two halves of a court */
export function describeGame(game: GameView): string {
  const emptyWord = game.state === 'done' ? 'unbekannt' : 'offen';
  const home = joinNames(game.home, emptyWord) + (game.homeNote ? ` (${game.homeNote})` : '');
  const guest = joinNames(game.guest, emptyWord) + (game.guestNote ? ` (${game.guestNote})` : '');
  const sets = game.sets.map((set) => `${set.home} zu ${set.guest}`);
  if (game.running) {
    sets.push(
      `${game.running.number}. Satz läuft: ${game.running.home} zu ${game.running.guest}`,
    );
  }
  const winner =
    game.winner &&
    `Sieg für ${joinNames(game.winner === 'home' ? game.home : game.guest, emptyWord)}`;
  return [
    `${game.name}: ${home} gegen ${guest}`,
    game.statusWord === 'Kampflos' ? 'Kampflos' : undefined,
    sets.join(', '),
    winner,
  ]
    .filter(Boolean)
    .join('. ');
}

const NUMBERS = ['Kein', 'Ein', 'Zwei', 'Drei', 'Vier', 'Fünf', 'Sechs', 'Sieben', 'Acht'];

/** "Vier Spiele", "Ein Spiel" */
export function countGames(count: number): string {
  return `${NUMBERS[count] ?? count} ${count <= 1 ? 'Spiel' : 'Spiele'}`;
}

/** How close it was, in one or two sentences. For a finished match only. */
export function describeCloseness(games: GameView[], view: TieView): string {
  const bvm = view.team?.shortName ?? view.bvm.name;
  const long = games.filter((g) => g.sets.filter((set) => !set.credited).length === 3);
  const wonByBvm = long.filter((g) => g.winner === view.bvm.side).length;
  if (long.length === 0) return 'Kein Spiel ging in den dritten Satz.';

  const start = `${countGames(long.length)} ${long.length === 1 ? 'ging' : 'gingen'} in den dritten Satz.`;
  if (long.length === 1) {
    return `${start} ${bvm} hat es ${wonByBvm === 1 ? 'gewonnen' : 'verloren'}.`;
  }
  const share =
    wonByBvm === long.length
      ? 'alle'
      : wonByBvm === 0
        ? 'keins davon'
        : wonByBvm === 1
          ? 'eins davon'
          : `${(NUMBERS[wonByBvm] ?? '').toLowerCase()} davon`;
  return `${start} ${bvm} hat ${share} gewonnen.`;
}

/** What is over, what runs, what is still to come. For a running match. */
export function describeProgress(games: GameView[]): string {
  const count = (state: GameState) => games.filter((g) => g.state === state).length;
  const done = count('done');
  const live = count('live');
  const ahead = games.length - done - live;
  return [
    done > 0 && `${done} ${done === 1 ? 'Spiel ist' : 'Spiele sind'} entschieden`,
    live > 0 && `${live} ${live === 1 ? 'läuft' : 'laufen'}`,
    ahead > 0 && `${ahead} ${ahead === 1 ? 'kommt' : 'kommen'} noch`,
  ]
    .filter(Boolean)
    .join(', ')
    .concat('.');
}

/** The heading of the page says in words what the cards say in digits. */
export function getHeadline(view: TieView, nowMs: number): string {
  const bvm = view.team?.shortName ?? view.bvm.name;
  switch (view.state) {
    case 'live': {
      if (view.bvm.matches > view.opponent.matches) return `${bvm} führt`;
      if (view.bvm.matches < view.opponent.matches) return `${bvm} liegt zurück`;
      return view.bvm.matches === 0 ? `${bvm} spielt gerade` : 'Es steht unentschieden';
    }
    case 'played': {
      const isWalkover = Boolean(view.tie.tieWalkover);
      if (view.result === 'Sieg') return `${isWalkover ? 'Kampfloser ' : ''}Sieg für ${bvm}`;
      if (view.result === 'Niederlage') {
        return `${isWalkover ? 'Kampflose ' : ''}Niederlage für ${bvm}`;
      }
      return `${bvm} spielt unentschieden`;
    }
    case 'soon':
      return `${bvm} spielt ${getCountdownText(view.tie.scheduledAt, nowMs)}`;
    case 'waiting':
      return 'Noch kein Ergebnis';
    case 'open':
      return 'Das Ergebnis fehlt noch';
    case 'postponed':
      return 'Das Spiel ist verlegt';
    case 'cancelled':
      return 'Das Spiel ist abgesagt';
  }
}
