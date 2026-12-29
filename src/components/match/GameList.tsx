import { DISCIPLINE_META, type DisciplineCode } from '../../types/domain';
import { describeGame, type GameSet, type GameView, type Side } from './gameView';

/** The finished sets on the centre line. The winner of a set is bold. */
export function GameSets({ sets }: { sets: GameSet[] }) {
  return sets.map((set, i) => (
    <span className="game__set" key={i} data-credited={set.credited || undefined}>
      <span data-won={set.won === 'home' || undefined}>{set.home}</span>
      <span data-won={set.won === 'guest' || undefined}>{set.guest}</span>
    </span>
  ));
}

function GameSide({
  game,
  side,
  isBvm,
  sentByGuest,
  emptyFallback,
}: {
  game: GameView;
  side: Side;
  isBvm: boolean;
  sentByGuest: boolean;
  emptyFallback: string;
}) {
  const names = side === 'home' ? game.home : game.guest;
  const note = side === 'home' ? game.homeNote : game.guestNote;
  return (
    <span
      className="game__side"
      data-side={side}
      data-won={game.winner === side || undefined}
      data-bvm={isBvm || undefined}
      lang="de"
    >
      {names.map((name, i) => (
        <span className="game__name" key={i}>
          {name}
        </span>
      ))}
      {names.length === 0 && !note && (
        <span className="game__note">{emptyFallback}</span>
      )}
      {note && (
        <span
          className={
            note === 'Aufgabe' ? 'game__note game__note--strong' : 'game__note'
          }
        >
          {note}
        </span>
      )}
      {sentByGuest && <span className="game__note">vom Gegner</span>}
    </span>
  );
}

interface GameListProps {
  games: GameView[];
  /** The half of BVM: its plate is crimson */
  bvmSide: Side;
  label: string;
  /** For a captain: a tap on a game opens the scorer */
  onEdit?: (code: DisciplineCode) => void;
  /** Names that came through the link for the guest team */
  sentByGuest?: ReadonlySet<DisciplineCode>;
}

/**
 * The games of a match on one court: home left, guest right, the sets on the
 * centre line. The name plate of each winner slides in from the edge. So the
 * whole evening is one picture: a crimson plate is a win for BVM.
 */
export function GameList({ games, bvmSide, label, onEdit, sentByGuest }: GameListProps) {
  return (
    <ol className="games" aria-label={label}>
      {games.map((game) => {
        const guestSide: Side = bvmSide === 'home' ? 'guest' : 'home';
        const showCenterWord =
          game.statusWord === 'Kampflos' ||
          (game.statusWord === 'Offen' && !onEdit && game.sets.length === 0);
        const bothSidesEmpty = game.home.length === 0 && game.guest.length === 0;
        const emptyFallback =
          game.state === 'done' || (showCenterWord && game.statusWord === 'Offen' && bothSidesEmpty)
            ? '–'
            : 'Offen';
        const renderSide = (side: Side) => (
          <GameSide
            game={game}
            side={side}
            isBvm={side === bvmSide}
            sentByGuest={
              onEdit !== undefined && side === guestSide && (sentByGuest?.has(game.code) ?? false)
            }
            emptyFallback={emptyFallback}
          />
        );
        const row = (
          <>
            {renderSide('home')}
            <span className="game__net">
              <span className="game__label" title={DISCIPLINE_META[game.code].fullLabel}>
                {game.label}
              </span>
              <GameSets sets={game.sets} />
              {showCenterWord && (
                <span className="game__word">{game.statusWord}</span>
              )}
              {onEdit && (
                <span className="game__edit">{game.state === 'done' ? 'Ändern' : 'Zählen'}</span>
              )}
            </span>
            {renderSide('guest')}
          </>
        );
        return (
          <li className="game" key={game.code} data-state={game.state}>
            {onEdit ? (
              <button
                type="button"
                className="game__row"
                aria-label={`${game.label} ${game.state === 'done' ? 'ändern' : 'zählen'}. ${describeGame(game)}`}
                onClick={() => onEdit(game.code)}
              >
                {row}
              </button>
            ) : (
              <>
                <p className="visually-hidden">{describeGame(game)}</p>
                <div className="game__row" aria-hidden="true">
                  {row}
                </div>
              </>
            )}
            {game.remark && (
              <p className="game__remark" lang="de">
                {game.remark}
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
