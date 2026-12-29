import { NumberCard } from '../../design/NumberCard';
import type { DisciplineCode } from '../../types/domain';
import { GameSets } from './GameList';
import { describeGame, type GameView } from './gameView';

/**
 * A game on the court now. The points of the running set hang on two yellow
 * cards, one on each half. The finished sets stand between them, as on the
 * real Zähltafel.
 */
export function RunningGames({
  games,
  onEdit,
}: {
  games: GameView[];
  onEdit?: (code: DisciplineCode) => void;
}) {
  return (
    <ul className="running-games">
      {games.map((game) => {
        const names = (list: string[], side: 'home' | 'guest') => (
          <span
            className="running-game__names"
            data-side={side}
            data-empty={list.length === 0 || undefined}
            lang="de"
          >
            {list.length > 0 ? (
              list.map((name, i) => <span key={i}>{name}</span>)
            ) : (
              <span className="running-game__empty">Offen</span>
            )}
          </span>
        );
        const content = (
          <>
            {names(game.home, 'home')}
            <span className="running-game__label" title={game.name}>
              {game.label}
            </span>
            {names(game.guest, 'guest')}
            <span className="running-game__half" data-side="home">
              <NumberCard value={game.running?.home ?? 0} tone="live" size="l" rings twoDigits />
            </span>
            <span className="running-game__net">
              <GameSets sets={game.sets} />
              <span className="running-game__no">{game.running?.number}. Satz</span>
              {game.court !== undefined && (
                <span className="running-game__no">Feld {game.court}</span>
              )}
              {onEdit && <span className="game__edit">Zählen</span>}
            </span>
            <span className="running-game__half" data-side="guest">
              <NumberCard
                value={game.running?.guest ?? 0}
                tone="live"
                size="l"
                rings
                twoDigits
                turnDelay={0.12}
              />
            </span>
          </>
        );
        return (
          <li key={game.code}>
            {onEdit ? (
              <button
                type="button"
                className="running-game"
                aria-label={`${game.label} zählen. ${describeGame(game)}`}
                onClick={() => onEdit(game.code)}
              >
                {content}
              </button>
            ) : (
              <>
                <p className="visually-hidden">{describeGame(game)}</p>
                <div className="running-game" aria-hidden="true">
                  {content}
                </div>
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}
