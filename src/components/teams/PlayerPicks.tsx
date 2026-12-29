import { useState } from 'react';
import { Button } from '../../design/Button';
import { IconCheck } from '../../design/icons';
import type { RankedRosterEntry } from '../../types/domain';

const FIRST_VIEW = 8;

/**
 * Plates with the names of the players. A tap says who can play. A long list
 * starts short: the first players, and everybody who is chosen.
 */
export function PlayerPicks({
  title,
  players,
  chosenNames,
  onToggle,
}: {
  title: string;
  players: RankedRosterEntry[];
  chosenNames: ReadonlySet<string>;
  onToggle: (player: RankedRosterEntry) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const shown = showAll
    ? players
    : players.filter((player, i) => i < FIRST_VIEW || chosenNames.has(player.name));
  const hidden = players.length - shown.length;

  if (players.length === 0) return null;

  return (
    <div role="group" aria-label={title} className="grid gap-2">
      <h3 className="font-semibold">{title}</h3>
      <div className="pick-list">
        {shown.map((player) => {
          const chosen = chosenNames.has(player.name);
          return (
            <button
              key={player.id}
              type="button"
              aria-pressed={chosen}
              onClick={() => onToggle(player)}
              className="pick"
            >
              <span className="pick__name">
                {player.name}
                {!player.aktiv && <span className="font-normal"> (nicht aktiv)</span>}
              </span>
              <span className="pick__rank">{player.rangCode}</span>
              {chosen && <IconCheck />}
            </button>
          );
        })}
      </div>
      {hidden > 0 && (
        <Button kind="line" className="justify-self-start" onClick={() => setShowAll(true)}>
          {hidden} weitere zeigen
        </Button>
      )}
    </div>
  );
}
