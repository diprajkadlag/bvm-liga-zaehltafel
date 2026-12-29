import { useEffect, useRef } from 'react';
import { Button } from '../../design/Button';
import { IconMinus } from '../../design/icons';
import { NumberCard, type CardTone } from '../../design/NumberCard';
import {
  canIncrementScore,
  getSetWinner,
  getWinnerFromSets,
  isThirdSetAllowed,
} from '../../domain/scoring';
import type { DisciplineMatch } from '../../types/domain';
import { IconSwap, IconUndo } from './captainIcons';
import {
  explainSets,
  getCall,
  getOfficialSets,
  getServe,
  getSet,
  isEmptySet,
  isRetired,
  isWalkover,
  otherSide,
  SIDES,
  type Side,
  type SideNames,
} from './scoreWords';
import type { Scorer } from './useScorer';
import { buzz, useWakeLock } from './useStage';

const SIDE_WORD: Record<Side, string> = { home: 'Heim', away: 'Gast' };

/** A finger that still counts fast must not start the next set by accident */
const NEXT_STEP_DELAY_MS = 300;

/** Names of the players at the centre line, the team above them */
export function SideHead({
  side,
  position,
  team,
  players,
}: {
  side: Side;
  position: 'left' | 'right';
  team: string;
  players: string[];
}) {
  const names = players.map((name) => name.trim()).filter(Boolean);
  return (
    <div className="side-head" data-position={position}>
      <span className="visually-hidden">{SIDE_WORD[side]}: </span>
      {names.length > 0 ? (
        <>
          <span className="side-head__team" lang="de">
            {team}
          </span>
          {names.map((name, i) => (
            <span key={i} className="side-head__name" lang="de">
              {name}
            </span>
          ))}
        </>
      ) : (
        <span className="side-head__name" lang="de">
          {team}
        </span>
      )}
    </div>
  );
}

/** The three sets as pairs of small cards on the line. A tap shows a set. */
function SetRail({
  draft,
  chosen,
  order,
  isBvm,
  onShow,
}: {
  draft: DisciplineMatch;
  chosen: number;
  order: readonly Side[];
  isBvm: (side: Side) => boolean;
  onShow: (index: number) => void;
}) {
  const sets = isWalkover(draft.outcome) ? getOfficialSets(draft) : draft.sets;
  const isOver = getWinnerFromSets(sets) !== null || isRetired(draft.outcome);
  return (
    <div className="set-rail" role="group" aria-label="Sätze">
      {[0, 1, 2].map((index) => {
        const set = getSet(sets, index);
        const winner = getSetWinner(set);
        const isLocked =
          isWalkover(draft.outcome) ||
          (index === 2 && !isThirdSetAllowed(draft.sets.slice(0, 2)));
        const isRunning = !winner && !isEmptySet(set) && !isOver;
        const isCurrent = index === chosen;
        const showZero = isCurrent && isEmptySet(set) && !isLocked && !isOver;
        const isFrame = isEmptySet(set) && !showZero;
        const tone = (side: Side): CardTone => {
          if (isFrame) return 'frame';
          if (isRunning) return 'live';
          return isBvm(side) ? 'bvm' : 'stock';
        };
        return (
          <button
            key={index}
            type="button"
            className="set-rail__set"
            aria-pressed={isCurrent}
            aria-label={`Satz ${index + 1} ${set.home}:${set.away}`}
            disabled={isLocked}
            onClick={() => onShow(index)}
          >
            <span className="set-rail__cards">
              {order.map((side) => (
                <NumberCard
                  key={side}
                  size="s"
                  twoDigits
                  value={isFrame ? null : set[side]}
                  tone={tone(side)}
                  faded={winner !== null && winner !== side}
                />
              ))}
            </span>
            <span className="set-rail__label">Satz {index + 1}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * The Zähltafel in the hand. Two huge cards fill the lower half of the screen:
 * a tap turns a card one point forward, the button below takes a point back,
 * and "Rückgängig" removes the last tap.
 */
export function ScorerCount({
  scorer,
  names,
  isHomeBvm,
  onDone,
}: {
  scorer: Scorer;
  names: SideNames;
  isHomeBvm: boolean;
  onDone: () => void;
}) {
  useWakeLock();
  const { draft, setIndex, showSet, log, swapped, step, canUndoPoint, undoPoint } = scorer;
  const { outcome } = draft;
  const order: readonly Side[] = swapped ? ['away', 'home'] : SIDES;
  const isBvm = (side: Side) => (side === 'home') === isHomeBvm;

  const walkover = isWalkover(outcome);
  const set = getSet(walkover ? getOfficialSets(draft) : draft.sets, setIndex);
  const setWinner = getSetWinner(set);
  const matchWinner = getWinnerFromSets(draft.sets);
  const isOver = matchWinner !== null || walkover || isRetired(outcome);
  const isRunning = !isOver && !setWinner && !isEmptySet(set);
  const problem = explainSets(draft.sets, outcome);
  const call = problem
    ? { title: 'Noch nicht gespeichert', text: problem }
    : getCall(draft, setIndex, names, log[setIndex]?.at(-1) ?? null);
  const serve = isOver ? null : getServe(draft.sets, log, setIndex);

  const spokenScore = [
    `Satz ${setIndex + 1}: ${set.home} zu ${set.away}.`,
    setWinner && `Satz ${setIndex + 1} ist zu Ende.`,
    matchWinner && `Sieg für ${names[matchWinner]}.`,
  ]
    .filter(Boolean)
    .join(' ');

  // The next step appears where the thumb is, so it waits for a moment after a set ends
  const readyAt = useRef(0);
  const isAtEnd = setWinner !== null || isOver;
  const wasAtEnd = useRef(isAtEnd);
  useEffect(() => {
    if (isAtEnd && !wasAtEnd.current) {
      readyAt.current = performance.now() + NEXT_STEP_DELAY_MS;
    }
    wasAtEnd.current = isAtEnd;
  }, [isAtEnd]);
  const whenReady = (action: () => void) => () => {
    if (performance.now() >= readyAt.current) action();
  };

  const count = (side: Side) => {
    if (walkover || !canIncrementScore(set, side)) return;
    if (!step(side, 1)) return;
    const next = { ...set, [side]: set[side] + 1 };
    buzz(getSetWinner(next) ? [40, 60, 90] : 18);
  };
  const takeBack = (side: Side) => {
    if (walkover || set[side] <= 0) return;
    if (!step(side, -1)) return;
    buzz([12, 40, 12]);
  };
  const handleUndo = () => {
    buzz([12, 30, 12]);
    undoPoint();
  };

  let nextStep = null;
  if (isOver) {
    nextStep = <Button onClick={whenReady(onDone)}>Fertig</Button>;
  } else if (setWinner && setIndex < 2) {
    nextStep = (
      <Button onClick={whenReady(() => showSet(setIndex + 1))}>
        Satz {setIndex + 2} beginnen
      </Button>
    );
  }

  return (
    <div className="counter" data-running={isRunning || undefined}>
      <SetRail
        draft={draft}
        chosen={setIndex}
        order={order}
        isBvm={isBvm}
        onShow={showSet}
      />

      <div className="counter__call">
        <div className="counter__call-body" aria-live="polite">
          <p className="counter__title">{call.title}</p>
          {call.text && <p className="counter__text">{call.text}</p>}
        </div>
        <div className="counter__tools">
          <button
            type="button"
            className="counter__tool"
            disabled={!canUndoPoint}
            onClick={handleUndo}
            aria-label="Rückgängig"
            title="Letzten Tipp rückgängig machen"
          >
            <IconUndo />
            <span>Rückgängig</span>
          </button>
          <button
            type="button"
            className="counter__tool"
            data-prompt={call.promptSwap || undefined}
            onClick={scorer.swapSides}
            aria-label="Seiten tauschen"
            title="Seiten tauschen"
          >
            <IconSwap />
          </button>
        </div>
      </div>

      <div className="counter__court">
        <span className="counter__centre" aria-hidden="true" />
        <p className="visually-hidden" role="status">
          {spokenScore}
        </p>

        <div className="counter__names">
          {order.map((side, i) => (
            <SideHead
              key={side}
              side={side}
              position={i === 0 ? 'left' : 'right'}
              team={names[side]}
              players={side === 'home' ? draft.homePlayers : draft.awayPlayers}
            />
          ))}
        </div>

        <div className="counter__cards-row">
          {order.map((side, i) => {
            const position = i === 0 ? 'left' : 'right';
            const canAdd = !walkover && canIncrementScore(set, side);
            const canSub = !walkover && set[side] > 0;
            return (
              <div key={side} className="counter__half" data-position={position}>
                {/* Not disabled: at the end of a set the keyboard would lose its place */}
                <button
                  type="button"
                  className="counter__turn"
                  aria-label={`${SIDE_WORD[side]} +1, ${names[side]} hat ${set[side]}`}
                  aria-disabled={!canAdd}
                  onClick={() => count(side)}
                >
                  <NumberCard
                    size="xl"
                    rings
                    twoDigits
                    value={outcome === 'double_walkover' ? null : set[side]}
                    tone={
                      outcome === 'double_walkover' ? 'frame' : isBvm(side) ? 'bvm' : 'stock'
                    }
                    faded={setWinner === otherSide(side)}
                  />
                </button>
                <p className="counter__serve">
                  {serve?.side === side && <span>Aufschlag {serve.from}</span>}
                </p>
                <Button
                  kind="line"
                  className="counter__back"
                  icon={<IconMinus />}
                  aria-label={`${SIDE_WORD[side]} -1, Punkt zurück`}
                  aria-disabled={!canSub}
                  onClick={() => takeBack(side)}
                >
                  Punkt zurück
                </Button>
              </div>
            );
          })}
        </div>

        {nextStep && <div className="counter__next">{nextStep}</div>}
      </div>
    </div>
  );
}
