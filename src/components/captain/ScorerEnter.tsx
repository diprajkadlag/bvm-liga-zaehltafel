import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Button } from '../../design/Button';
import { NumberCard } from '../../design/NumberCard';
import {
  getSetWinner,
  getWinnerFromSets,
  isThirdSetAllowed,
  validateSetScore,
} from '../../domain/scoring';
import type { SetScore } from '../../types/domain';
import { SideHead } from './ScorerCount';
import {
  explainSets,
  getCall,
  getOfficialSets,
  getSet,
  isEmptySet,
  isWalkover,
  otherSide,
  SIDES,
  type Side,
  type SideNames,
} from './scoreWords';
import type { Scorer } from './useScorer';
import { buzz } from './useStage';

const MAX_POINTS = 30;
const NUMBERS = Array.from({ length: MAX_POINTS + 1 }, (_, i) => i);
const SIDE_WORD: Record<Side, string> = { home: 'Heim', away: 'Gast' };

/** The points of one set. `null` is a card without a number. */
type Row = Record<Side, number | null>;

interface Place {
  set: number;
  side: Side;
  /** The set was full when the person chose this card: every number is possible */
  isChange?: boolean;
}

const PLACES: Place[] = [0, 1, 2].flatMap((set) => SIDES.map((side) => ({ set, side })));

const toRow = (set: SetScore): Row =>
  isEmptySet(set) ? { home: null, away: null } : { home: set.home, away: set.away };

const isBlank = (row: Row) => row.home === null && row.away === null;
const isFull = (row: Row) => row.home !== null && row.away !== null;
const toSet = (row: Row): SetScore => ({ home: row.home ?? 0, away: row.away ?? 0 });

/** The first number that is missing, as a sentence */
function findGap(rows: Row[], names: SideNames): string | null {
  const last = rows.reduce((found, row, i) => (isBlank(row) ? found : i), -1);
  for (const [i, row] of rows.slice(0, last + 1).entries()) {
    if (isBlank(row)) return `Satz ${i + 1} fehlt noch.`;
    const side = SIDES.find((s) => row[s] === null);
    if (side) return `In Satz ${i + 1} fehlen die Punkte von ${names[side]}.`;
  }
  return null;
}

/**
 * For a game that is already over: tap or type the points of each set.
 * The light numbers end the set, the dark ones leave it open. Numbers that
 * cannot be right are off.
 */
export function ScorerEnter({
  scorer,
  names,
  isHomeBvm,
  onDirtyChange,
  onDone,
}: {
  scorer: Scorer;
  names: SideNames;
  isHomeBvm: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  onDone: () => void;
}) {
  const { draft } = scorer;
  const walkover = isWalkover(draft.outcome);
  const [rows, setRows] = useState<Row[]>(() => {
    const sets = walkover ? getOfficialSets(draft) : draft.sets;
    return [0, 1, 2].map((i) => toRow(getSet(sets, i)));
  });
  const [place, setPlace] = useState<Place | null>(() =>
    walkover || getWinnerFromSets(draft.sets)
      ? null
      : (PLACES.find(({ set, side }) => rows[set]?.[side] === null) ?? null),
  );
  const [isOutOfRange, setIsOutOfRange] = useState(false);
  const removedThirdRef = useRef<Row | null>(null);
  const inputs = useRef(new Map<string, HTMLInputElement>());

  const gap = findGap(rows, names);
  const isDirty = gap !== null || explainSets(draft.sets, draft.outcome) !== null;
  useEffect(() => {
    onDirtyChange?.(isDirty);
    return () => onDirtyChange?.(false);
  }, [isDirty, onDirtyChange]);

  const getRow = (index: number): Row => rows[index] ?? { home: null, away: null };
  const canPlayThird = isThirdSetAllowed(rows.slice(0, 2).map(toSet));

  const choose = (next: Place | null) => {
    setPlace(next);
    if (next) {
      inputs.current.get(`${next.set}-${next.side}`)?.focus({ preventScroll: true });
    }
  };

  /** Where the next number goes: the other side, then the next set */
  const getNext = (from: Place, now: Row[]): Place | null => {
    const sets = now.slice(0, 2).map(toSet);
    const start = PLACES.findIndex((p) => p.set === from.set && p.side === from.side);
    return (
      PLACES.slice(start + 1).find(
        ({ set, side }) =>
          now[set]?.[side] === null && (set < 2 || isThirdSetAllowed(sets)),
      ) ??
      PLACES.slice(0, start).find(({ set, side }) => set < 2 && now[set]?.[side] === null) ??
      null
    );
  };

  const put = (at: Place, value: number | null, moveOn: boolean) => {
    const next = rows.map((row) => ({ ...row }));
    const row = next[at.set];
    if (!row) return;
    row[at.side] = value;
    // 21:18 becomes 24:?? when the new number does not fit to the old one
    if (
      at.isChange &&
      value !== null &&
      isFull(row) &&
      !validateSetScore(toSet(row), 'live').valid
    ) {
      row[otherSide(at.side)] = null;
    }
    const [first, second] = next;
    let removedThird = removedThirdRef.current;
    if (first && second && isFull(first) && isFull(second)) {
      const winner1 = getSetWinner(toSet(first));
      const winner2 = getSetWinner(toSet(second));
      const thirdRow = next[2] ?? { home: null, away: null };
      if (winner1 !== null && winner1 === winner2) {
        if (!isBlank(thirdRow)) removedThird = { ...thirdRow };
        next[2] = { home: null, away: null };
      } else if (isThirdSetAllowed([toSet(first), toSet(second)]) && removedThird) {
        if (isBlank(thirdRow)) next[2] = { ...removedThird };
        removedThird = null;
      }
    }
    if (findGap(next, names) === null) {
      if (!scorer.changeSets(next.map(toSet))) return;
    }
    removedThirdRef.current = removedThird;
    setRows(next);
    if (moveOn) choose(getNext(at, next));
  };

  const handleTyping = (at: Place) => (event: ChangeEvent<HTMLInputElement>) => {
    const text = event.target.value.replace(/\D/g, '');
    if (text === '') {
      setIsOutOfRange(false);
      put(at, null, false);
      return;
    }
    const typed = Number(text.slice(-3));
    if (typed > MAX_POINTS) {
      setIsOutOfRange(true);
      return;
    }
    setIsOutOfRange(false);
    // After "21" or "9" no other digit can follow
    put(at, typed, text.length > 1 || typed > 3);
  };

  const getFit = (number: number): 'ends' | 'open' | 'never' => {
    if (!place) return 'never';
    const other = getRow(place.set)[otherSide(place.side)];
    if (other === null) return 'ends';
    const set = { home: other, away: other, [place.side]: number };
    if (getSetWinner(set)) return 'ends';
    return place.isChange || validateSetScore(set, 'live').valid ? 'open' : 'never';
  };

  const problem = gap ?? explainSets(draft.sets, draft.outcome);
  const isOver = walkover || (!problem && getWinnerFromSets(draft.sets) !== null);
  const result = getCall(draft, 0, names, null);

  let title: string;
  let text: string | undefined;
  if (isOutOfRange) {
    title = 'Punkte müssen zwischen 0 und 30 liegen.';
    text = 'In einem Satz sind 0 bis 30 Punkte möglich.';
  } else if (problem && !(gap && place)) {
    title = 'Noch nicht gespeichert';
    text = problem;
  } else if (place) {
    title = `Satz ${place.set + 1}: Punkte von ${names[place.side]}`;
  } else {
    title = isOver ? result.title : 'Tippe auf eine Karte';
    text = walkover ? result.text : 'Tippe auf eine Karte, um die Zahl zu ändern.';
  }

  return (
    <div className="entry">
      <div className="entry__sets">
        <span className="entry__centre" aria-hidden="true" />
        <div className="entry__heads">
          <SideHead side="home" position="left" team={names.home} players={draft.homePlayers} />
          <SideHead side="away" position="right" team={names.away} players={draft.awayPlayers} />
        </div>
        {[0, 1, 2].map((index) => {
          const row = getRow(index);
          const isLocked = walkover || (index === 2 && !canPlayThird && isBlank(row));
          const winner = isFull(row) ? getSetWinner(toSet(row)) : null;
          return (
            <div
              key={index}
              className="entry__set"
              role="group"
              aria-label={`Satz ${index + 1}`}
            >
              <span className="entry__label">Satz {index + 1}</span>
              {SIDES.map((side) => {
                const isBvm = (side === 'home') === isHomeBvm;
                const key = `${index}-${side}`;
                const isEmpty = row[side] === null;
                return (
                  <span
                    key={side}
                    className="entry__card"
                    data-chosen={(place?.set === index && place.side === side) || undefined}
                  >
                    <NumberCard
                      value={isLocked && isBlank(row) ? null : (row[side] ?? 0)}
                      twoDigits
                      tone={isLocked && isBlank(row) ? 'frame' : isBvm ? 'bvm' : 'stock'}
                      faded={isEmpty || winner === otherSide(side)}
                    />
                    <input
                      ref={(element) => {
                        if (element) inputs.current.set(key, element);
                        else inputs.current.delete(key);
                      }}
                      className="entry__input"
                      type="text"
                      // No keyboard of the phone: the wall of numbers is larger
                      inputMode="none"
                      autoComplete="off"
                      placeholder="0"
                      aria-label={`Satz ${index + 1} ${SIDE_WORD[side]}`}
                      value={row[side] ?? ''}
                      disabled={isLocked}
                      onFocus={(event) => {
                        event.target.select();
                        if (place?.set === index && place.side === side) return;
                        setPlace({ set: index, side, isChange: isFull(row) });
                      }}
                      onChange={handleTyping({ set: index, side, isChange: isFull(row) })}
                    />
                  </span>
                );
              })}
              {index === 2 && isLocked && !walkover && (
                <span className="entry__note">nur bei 1:1</span>
              )}
            </div>
          );
        })}
      </div>

      <div className="entry__call" aria-live="polite">
        <div>
          <p className="entry__title">{title}</p>
          {text && <p className="entry__text">{text}</p>}
        </div>
        {walkover && (
          <Button
            kind="line"
            onClick={() => scorer.setOutcome('regular', 'Das Spiel zählt wieder normal.')}
          >
            Doch gespielt
          </Button>
        )}
      </div>

      <div className="number-wall" role="group" aria-label="Punkte wählen">
        {NUMBERS.map((number) => {
          const fit = getFit(number);
          return (
            <button
              key={number}
              type="button"
              className="number-wall__key"
              data-fit={fit}
              aria-pressed={(place && getRow(place.set)[place.side] === number) || undefined}
              disabled={fit === 'never'}
              // The focus stays on the card, so a person can also type
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                if (!place) return;
                buzz(12);
                setIsOutOfRange(false);
                put(place, number, true);
              }}
            >
              {number}
            </button>
          );
        })}
        <button
          type="button"
          className="number-wall__key number-wall__word"
          data-fit="open"
          disabled={!place || isBlank(getRow(place.set))}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            if (!place) return;
            const other = otherSide(place.side);
            put({ ...place, isChange: false }, null, false);
            if (getRow(place.set)[other] !== null) choose({ set: place.set, side: other });
          }}
        >
          Löschen
        </button>
        <button
          type="button"
          className="number-wall__key number-wall__word"
          data-fit={isOver ? 'ends' : 'open'}
          onClick={onDone}
        >
          Fertig
        </button>
      </div>
    </div>
  );
}
