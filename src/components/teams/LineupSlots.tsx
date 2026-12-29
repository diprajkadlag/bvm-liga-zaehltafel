import { Fragment } from 'react';
import { Button } from '../../design/Button';
import { IconAlert } from '../../design/icons';
import {
  DISCIPLINE_META,
  DISCIPLINE_ORDER,
  type RankedRosterEntry,
  type StandardDisciplineCode,
  type TeamRoster,
} from '../../types/domain';
import {
  teamCodeOf,
  type HdComparison,
  type LineupAssignment,
  type LineupValidationResult,
} from '../../utils/lineupRules';

const MAX_GAMES = 2;

function getSlotName(code: StandardDisciplineCode, slot: number): string {
  if (code === 'GD') return slot === 0 ? 'Herr' : 'Dame';
  if (DISCIPLINE_META[code].playerSlots === 1) return code === 'DE' ? 'Spielerin' : 'Spieler';
  return `${code === 'DD' ? 'Spielerin' : 'Spieler'} ${slot + 1}`;
}

/** The rule for the two men's doubles, in words */
function HdRule({ hd, onSwap }: { hd: HdComparison; onSwap: () => void }) {
  let text: string;
  switch (hd.status) {
    case 'incomplete':
      text =
        'Das Paar mit der kleineren Summe der Ränge spielt 1. HD. Die Summe steht hier, wenn beide Paare voll sind.';
      break;
    case 'valid':
      text = `1. HD hat die Summe ${hd.hd1Sum}, 2. HD hat ${hd.hd2Sum}. Die Reihenfolge stimmt.`;
      break;
    case 'equal':
      text = `Gleiche Platzziffernsumme (${hd.hd1Sum}): Der bestplatzierte Herr spielt im 1. HD. Die Reihenfolge stimmt.`;
      break;
    case 'swapped_error':
      text =
        hd.hd1Sum === hd.hd2Sum
          ? `Gleiche Platzziffernsumme (${hd.hd1Sum}): Der bestplatzierte Herr muss im 1. HD spielen — muss getauscht werden!`
          : `2. HD (${hd.hd2Sum}) hat eine niedrigere Platzziffernsumme als 1. HD (${hd.hd1Sum}) — muss getauscht werden!`;
      break;
  }
  return (
    <div
      data-testid="hd-sum-comparison"
      className="lineup__rule"
      data-strong={hd.status === 'swapped_error' || undefined}
    >
      <p>{text}</p>
      {hd.status !== 'incomplete' && (
        <Button kind="line" onClick={onSwap}>
          Paare tauschen
        </Button>
      )}
    </div>
  );
}

/** The eight games. The name of the game is painted on the board, the players slide in. */
export function LineupSlots({
  assignment,
  validation,
  roster,
  men,
  women,
  onChange,
  onSwapHd,
}: {
  assignment: LineupAssignment;
  validation: LineupValidationResult;
  roster: TeamRoster;
  men: RankedRosterEntry[];
  women: RankedRosterEntry[];
  onChange: (code: StandardDisciplineCode, slot: number, playerId: string) => void;
  onSwapHd: () => void;
}) {
  const getPool = (code: StandardDisciplineCode, slot: number) => {
    if (code === 'GD') return slot === 0 ? men : women;
    return DISCIPLINE_META[code].allowedGenders.includes('m') ? men : women;
  };

  const describe = (player: RankedRosterEntry) => {
    const games = validation.usageCounts.get(player.id) ?? 0;
    const isOwn = roster.men.includes(player) || roster.women.includes(player);
    return [
      `${player.name} (${player.rangCode})`,
      games > 0 && `${games} von ${MAX_GAMES} Spielen`,
      !player.aktiv && 'nicht aktiv',
      !isOwn && `Team ${teamCodeOf(player)}`,
    ]
      .filter(Boolean)
      .join(', ');
  };

  return (
    <div className="lineup-box">
      <div className="lineup">
        {DISCIPLINE_ORDER.map((code) => {
          const meta = DISCIPLINE_META[code];
          const wrong = validation.errors.some((issue) => issue.disciplines.includes(code));
          return (
            <Fragment key={code}>
              <div role="group" aria-label={meta.fullLabel} className="lineup__game">
                <span className="lineup__label">
                  <abbr title={meta.fullLabel} className="no-underline">
                    {meta.shortLabel}
                  </abbr>
                  {wrong && (
                    <>
                      <IconAlert />
                      <span className="visually-hidden">Hier ist ein Fehler</span>
                    </>
                  )}
                </span>
                <div className="lineup__slots">
                  {Array.from({ length: meta.playerSlots }, (_, slot) => {
                    const selected = assignment[code][slot] ?? null;
                    const slotName = getSlotName(code, slot);
                    return (
                      <select
                        key={slot}
                        id={`planner-${code}-${slot}`}
                        aria-label={`${meta.shortLabel} ${slotName}`}
                        aria-invalid={wrong || undefined}
                        value={selected?.id ?? ''}
                        data-empty={!selected || undefined}
                        onChange={(event) => onChange(code, slot, event.target.value)}
                        className="field__control"
                      >
                        <option value="">{slotName} wählen</option>
                        {getPool(code, slot).map((player) => (
                          <option key={player.id} value={player.id}>
                            {describe(player)}
                          </option>
                        ))}
                      </select>
                    );
                  })}
                </div>
              </div>
              {code === '2HD' && (
                <HdRule hd={validation.hdComparison} onSwap={onSwapHd} />
              )}
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}
