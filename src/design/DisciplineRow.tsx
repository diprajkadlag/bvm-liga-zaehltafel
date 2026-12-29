import { formatPlayerName } from '../domain/privacy';
import { evaluateDiscipline, getSetWinner } from '../domain/scoring';
import {
  DISCIPLINE_META,
  type DisciplineMatch,
  type PlayerNameMode,
  type SetScore,
} from '../types/domain';
import { MatchList } from './MatchRow';
import { NumberCard } from './NumberCard';

interface DisciplineRowProps {
  match: DisciplineMatch;
  playerNameMode: PlayerNameMode;
}

function getPlayers(
  names: string[],
  mode: PlayerNameMode,
  emptyLabel: string,
): string[] {
  const filled = names.map((n) => n.trim()).filter(Boolean);
  return filled.length > 0 ? filled.map((n) => formatPlayerName(n, mode)) : [emptyLabel];
}

/** The note of a walkover or of a player who gave up, on the side it concerns */
function getNotes(match: DisciplineMatch): { home?: string; guest?: string } {
  switch (match.outcome) {
    case 'home_walkover_win':
      return { guest: 'nicht angetreten' };
    case 'away_walkover_win':
      return { home: 'nicht angetreten' };
    case 'double_walkover':
      return { home: 'nicht angetreten', guest: 'nicht angetreten' };
    case 'home_retired':
      return { home: 'Aufgabe' };
    case 'away_retired':
      return { guest: 'Aufgabe' };
    default:
      return {};
  }
}

/**
 * One of the eight games, seen from above: the home players stand left, the
 * guest players right, the sets stand on the centre line. The winner is bold.
 * The running set hangs on two yellow cards.
 */
export function DisciplineRow({ match, playerNameMode }: DisciplineRowProps) {
  const ev = evaluateDiscipline(match);
  const meta = DISCIPLINE_META[match.code];
  const isLive =
    ev.isLive || (match.outcome === 'live' && match.sets.length > 0 && !ev.isDecided);
  const notes = getNotes(match);

  const sets: SetScore[] = isLive
    ? match.sets
    : ev.displaySets.map((text) => {
        const [home = '0', away = '0'] = text.split(':');
        return { home: Number.parseInt(home, 10), away: Number.parseInt(away, 10) };
      });
  const running = isLive ? sets.at(-1) : undefined;
  const finished = running && getSetWinner(running) === null ? sets.slice(0, -1) : sets;
  const showCards = running !== undefined && getSetWinner(running) === null;

  const emptyLabel = ev.isDecided ? '–' : 'Offen';
  const side = (names: string[], which: 'home' | 'guest', lost: boolean, note?: string) => (
    <div className="discipline-row__side" data-side={which} data-lost={lost || undefined}>
      {getPlayers(names, playerNameMode, emptyLabel).map((name, i) => (
        <span key={i}>{name}</span>
      ))}
      {note && <span className="discipline-row__note">{note}</span>}
    </div>
  );

  return (
    <li className="discipline-row" data-state={isLive ? 'live' : undefined}>
      {side(match.homePlayers, 'home', ev.isDecided && ev.winner === 'away', notes.home)}
      <div className="discipline-row__centre">
        <span className="discipline-row__label">
          <abbr className="no-underline" title={meta.fullLabel}>
            {meta.shortLabel}
          </abbr>
          {isLive && match.court !== undefined && (
            <span className="discipline-row__court">Feld {match.court}</span>
          )}
        </span>
        {finished.map((set, i) => (
          <span className="discipline-row__set" key={i}>
            <span data-won={set.home > set.away || undefined}>{set.home}</span>
            <span data-won={set.away > set.home || undefined}>{set.away}</span>
          </span>
        ))}
        {showCards && running && (
          <span className="discipline-row__cards">
            <NumberCard value={running.home} tone="live" size="s" twoDigits />
            <NumberCard value={running.away} tone="live" size="s" twoDigits />
            <span className="visually-hidden">
              Laufender Satz: {running.home} zu {running.away}
            </span>
          </span>
        )}
      </div>
      {side(match.awayPlayers, 'guest', ev.isDecided && ev.winner === 'home', notes.guest)}
    </li>
  );
}

/** All games of a match. In a wide place two games stand side by side. */
export function DisciplineList({
  matches,
  playerNameMode,
  label,
}: {
  matches: DisciplineMatch[];
  playerNameMode: PlayerNameMode;
  label?: string;
}) {
  return (
    <div className="discipline-list">
      <MatchList label={label}>
        {matches.map((match) => (
          <DisciplineRow key={match.code} match={match} playerNameMode={playerNameMode} />
        ))}
      </MatchList>
    </div>
  );
}
