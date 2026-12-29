import { useEffect, useRef, useState } from 'react';
import { MAX_NOTE_LENGTH } from '../../domain/schemas';
import {
  canIncrementScore,
  getSetWinner,
  getWinnerFromSets,
  isThirdSetAllowed,
  validateDisciplineSets,
} from '../../domain/scoring';
import {
  DISCIPLINE_META,
  type DisciplineMatch,
  type DisciplineOutcome,
  type SetScore,
} from '../../types/domain';
import {
  getSet,
  isEmptySet,
  isRetired,
  isWalkover,
  type PointLog,
  type Side,
} from './scoreWords';

const REMOTE_NOTE_MS = 3000;
const MAX_HISTORY = 40;

export type SaveState = 'idle' | 'saving' | 'saved' | 'unsaved';

interface PointSnapshot {
  sets: SetScore[];
  outcome: DisciplineOutcome;
  log: PointLog;
  setIndex: number;
}

/** Every place for a player exists, also the empty ones */
function withAllSlots(match: DisciplineMatch): DisciplineMatch {
  const { playerSlots } = DISCIPLINE_META[match.code];
  const fill = (names: string[]) =>
    Array.from({ length: playerSlots }, (_, i) => names[i] ?? '');
  return {
    ...match,
    homePlayers: fill(match.homePlayers),
    awayPlayers: fill(match.awayPlayers),
    sets: match.sets.map((set) => ({ ...set })),
  };
}

function withoutEmptyEnd(sets: SetScore[]): SetScore[] {
  const copy = sets.map(({ home, away }) => ({ home, away }));
  while (copy.length > 0 && isEmptySet(getSet(copy, copy.length - 1))) copy.pop();
  return copy;
}

function cloneLog(log: PointLog): PointLog {
  return [0, 1, 2].map((i) => [...(log[i] ?? [])]);
}

/**
 * All that a captain can enter, as one text. The time of the save is not part of
 * it: the app adds it after each save.
 */
function toEntryText(discipline: DisciplineMatch): string {
  return JSON.stringify([
    discipline.court ?? null,
    discipline.homePlayers.map((name) => name.trim()),
    discipline.awayPlayers.map((name) => name.trim()),
    discipline.sets.map((s) => [s.home, s.away]),
    discipline.outcome,
    discipline.note ?? '',
  ]);
}

function hasValidSets(discipline: DisciplineMatch): boolean {
  return validateDisciplineSets(discipline.sets, discipline.outcome).valid;
}

/** A result with a typing error stays on the screen, but the app does not save it. */
function isUnsavedEntry(
  draft: DisciplineMatch,
  lastKnownEntry?: string,
): boolean {
  return !hasValidSets(draft) && toEntryText(draft) !== lastKnownEntry;
}

/** What the sets say about the game, when nobody gave up and nobody was missing */
function getRegularOutcome(sets: SetScore[]): DisciplineOutcome {
  if (getWinnerFromSets(sets)) return 'completed';
  return sets.length > 0 ? 'live' : 'pending';
}

/** The set that a person wants to see first: the running one, or the next one */
function getOpenSet(sets: SetScore[]): number {
  if (sets.length === 0) return 0;
  const last = sets.length - 1;
  const isOver = getSetWinner(getSet(sets, last)) !== null;
  return isOver && last < 2 && getWinnerFromSets(sets) === null ? last + 1 : Math.min(last, 2);
}

interface Memory {
  log: PointLog;
  /** The guest team stands left on the screen, as on the court */
  swapped: boolean;
}

function readMemory(key: string): Memory {
  try {
    const stored: unknown = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    if (stored && typeof stored === 'object' && 'log' in stored && Array.isArray(stored.log)) {
      return stored as Memory;
    }
  } catch {
    // Old or broken data: begin again
  }
  return { log: [[], [], []], swapped: false };
}

/**
 * The state of one game while a captain counts it. Each change is saved at once,
 * except sets that cannot be right: they wait until the person corrects them.
 */
export function useScorer(
  discipline: DisciplineMatch,
  onSave: (next: DisciplineMatch) => Promise<string | void>,
  memoryKey: string,
  isOfficialResult = false,
) {
  const [draft, setDraft] = useState(() => withAllSlots(discipline));
  const draftRef = useRef(draft);
  // The last state from the app, and after it the own saves that still have no answer
  const knownEntriesRef = useRef<string[]>([toEntryText(draft)]);
  const [openSaves, setOpenSaves] = useState(0);
  const [saveProblem, setSaveProblem] = useState<string | void>();
  // Set 3 comes back when sets 1 and 2 were only for a moment 2:0
  const removedThirdSetRef = useRef<SetScore | null>(null);
  const mayChangeRef = useRef(!isOfficialResult);
  const [setIndex, setSetIndex] = useState(() => getOpenSet(discipline.sets));
  const [remote, setRemote] = useState({ version: 0, isNew: false });
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [undo, setUndo] = useState<{ before: DisciplineMatch; text: string } | null>(null);
  const [history, setHistory] = useState<PointSnapshot[]>([]);
  const [memory, setMemory] = useState(() => readMemory(memoryKey));
  const memoryRef = useRef(memory);
  memoryRef.current = memory;

  useEffect(() => {
    try {
      sessionStorage.setItem(memoryKey, JSON.stringify(memory));
    } catch {
      // Without storage only the note about the serve is lost
    }
  }, [memory, memoryKey]);

  // Another device changed this game
  useEffect(() => {
    // The answer to an earlier tap can arrive late. It must not undo a newer tap.
    if (openSaves > 0) return;
    const incoming = withAllSlots(discipline);
    const known = knownEntriesRef.current.indexOf(toEntryText(incoming));
    if (known !== -1) {
      knownEntriesRef.current.splice(0, known);
      return;
    }
    // Keep numbers that the person is still correcting
    if (isUnsavedEntry(draftRef.current, knownEntriesRef.current.at(-1))) return;
    knownEntriesRef.current = [toEntryText(incoming)];
    removedThirdSetRef.current = null;
    draftRef.current = incoming;
    setDraft(incoming);
    setUndo(null);
    setHistory([]);
    setRemote(({ version }) => ({ version: version + 1, isNew: true }));
  }, [discipline, openSaves]);

  useEffect(() => {
    if (!remote.isNew) return;
    const timer = window.setTimeout(
      () => setRemote((now) => ({ ...now, isNew: false })),
      REMOTE_NOTE_MS,
    );
    return () => window.clearTimeout(timer);
  }, [remote.isNew]);

  const save = async (next: DisciplineMatch) => {
    knownEntriesRef.current.push(toEntryText(next));
    setOpenSaves((count) => count + 1);
    setSaveState('saving');
    try {
      const problem = await onSave(next);
      setSaveProblem(problem);
      setSaveState(problem ? 'unsaved' : 'saved');
    } finally {
      setOpenSaves((count) => count - 1);
    }
  };

  /** Takes over a change. Gives back `false` when the captain does not want it. */
  const change = (next: DisciplineMatch): boolean => {
    if (!mayChangeRef.current) {
      if (
        !window.confirm(
          'Dieses Ergebnis kommt von turnier.de. Trotzdem hier ändern?',
        )
      ) {
        return false;
      }
      mayChangeRef.current = true;
    }
    draftRef.current = next;
    setDraft(next);
    if (hasValidSets(next)) {
      void save(next);
    } else {
      setSaveState('unsaved');
    }
    return true;
  };

  const changeSets = (sets: SetScore[], clearHistory = true): boolean => {
    const latest = draftRef.current;
    const next = [0, 1, 2].map((i) => ({ ...getSet(sets, i) }));
    // Clear Set 3 only when Sets 1 & 2 really decide the match (2:0).
    const winner1 = getSetWinner(getSet(next, 0));
    const winner2 = getSetWinner(getSet(next, 1));
    const canPlayThird = isThirdSetAllowed(next.slice(0, 2));
    const isThirdEmpty = isEmptySet(getSet(next, 2));
    let removedThird = removedThirdSetRef.current;
    if (winner1 !== null && winner1 === winner2) {
      if (!isThirdEmpty) removedThird = { ...getSet(next, 2) };
      next[2] = { home: 0, away: 0 };
    } else if (canPlayThird && removedThird) {
      // On the way from 19:21 to 21:23 the set is 21:0 for a moment
      if (isThirdEmpty) next[2] = { ...removedThird };
      removedThird = null;
    }
    const trimmed = withoutEmptyEnd(next);
    const nextOutcome = isRetired(latest.outcome)
      ? latest.outcome
      : getRegularOutcome(trimmed);
    if (!change({ ...latest, sets: trimmed, outcome: nextOutcome })) return false;
    removedThirdSetRef.current = removedThird;
    if (!canPlayThird) setSetIndex((i) => Math.min(i, 1));
    setUndo(null);
    if (clearHistory) setHistory([]);
    return true;
  };

  /** One point more or one point less in the set on the screen */
  const step = (side: Side, delta: 1 | -1): boolean => {
    const latest = draftRef.current;
    if (isWalkover(latest.outcome)) return false;
    const set = getSet(latest.sets, setIndex);
    if (delta === 1 ? !canIncrementScore(set, side) : set[side] <= 0) return false;

    const snapshot: PointSnapshot = {
      sets: latest.sets.map((s) => ({ ...s })),
      outcome: latest.outcome,
      log: cloneLog(memoryRef.current.log),
      setIndex,
    };
    const sets = [0, 1, 2].map((i) => ({ ...getSet(latest.sets, i) }));
    sets[setIndex] = { ...set, [side]: set[side] + delta };
    if (!changeSets(sets, false)) return false;

    setHistory((prev) => [...prev.slice(-(MAX_HISTORY - 1)), snapshot]);
    setMemory((now) => {
      const log = cloneLog(now.log);
      const points = log[setIndex] ?? [];
      if (delta === 1) points.push(side);
      else if (points.includes(side)) points.splice(points.lastIndexOf(side), 1);
      log[setIndex] = points;
      return { ...now, log };
    });
    return true;
  };

  /** Removes the last point tap in ScorerCount */
  const undoPoint = () => {
    const last = history.at(-1);
    if (!last) return;
    const latest = draftRef.current;
    if (
      !change({
        ...latest,
        sets: last.sets.map((s) => ({ ...s })),
        outcome: last.outcome,
      })
    ) {
      return;
    }
    setHistory((prev) => prev.slice(0, -1));
    setMemory((now) => ({ ...now, log: cloneLog(last.log) }));
    setSetIndex(last.setIndex);
  };

  /** A change that one tap can take back (outcome or reset) */
  const changeWithUndo = (next: DisciplineMatch, text: string): boolean => {
    const before = draftRef.current;
    if (!change(next)) return false;
    setHistory([]);
    setUndo({ before, text });
    return true;
  };

  const setOutcome = (outcome: DisciplineOutcome | 'regular', text: string): boolean => {
    const latest = draftRef.current;
    if (outcome === 'regular') {
      const regular = getRegularOutcome(latest.sets);
      return changeWithUndo({ ...latest, outcome: regular }, text);
    }
    if (isWalkover(outcome)) {
      const lost = [latest.sets.length > 0 && 'Sätze'].filter(Boolean);
      if (
        lost.length > 0 &&
        !window.confirm(
          `Damit werden eingetragene Daten gelöscht: ${lost.join(' und ')}. Fortfahren?`,
        )
      ) {
        return false;
      }
    }
    const changed = changeWithUndo(
      { ...latest, outcome, sets: isWalkover(outcome) ? [] : latest.sets },
      text,
    );
    if (changed && isWalkover(outcome)) removedThirdSetRef.current = null;
    return changed;
  };

  const reset = (text: string): boolean => {
    const latest = draftRef.current;
    const lost = [
      latest.sets.length > 0 && 'Sätze',
      latest.note && 'Notiz',
    ].filter(Boolean);
    if (
      lost.length > 0 &&
      !window.confirm(
        `Damit werden eingetragene Daten gelöscht: ${lost.join(' und ')}. Fortfahren?`,
      )
    ) {
      return false;
    }
    if (
      !changeWithUndo(
        { ...latest, sets: [], outcome: 'pending', note: undefined },
        text,
      )
    ) {
      return false;
    }
    removedThirdSetRef.current = null;
    setMemory((now) => ({ ...now, log: [[], [], []] }));
    setSetIndex(0);
    return true;
  };

  const takeBack = () => {
    if (!undo) return;
    // Names that were typed since then stay
    const { homePlayers, awayPlayers, court } = draftRef.current;
    const next = { ...undo.before, homePlayers, awayPlayers, court };
    if (!change(next)) return;
    setUndo(null);
    setSetIndex(getOpenSet(next.sets));
  };

  const setPlayers = (side: Side, names: string[]) => {
    change({
      ...draftRef.current,
      [side === 'home' ? 'homePlayers' : 'awayPlayers']: names,
    });
  };

  const setCourt = (court: number | undefined) => {
    change({ ...draftRef.current, court });
  };

  const setNote = (rawNote: string) => {
    // Some keyboards on phones ignore the `maxLength` of the input
    const note = rawNote.slice(0, MAX_NOTE_LENGTH);
    change({ ...draftRef.current, note: note || undefined });
  };

  const hasUnsavedInvalid = isUnsavedEntry(
    draft,
    knownEntriesRef.current.at(-1),
  );

  return {
    draft,
    setIndex,
    showSet: setSetIndex,
    saveState,
    saveProblem,
    hasUnsavedInvalid,
    /** Grows with each change from another device */
    remoteVersion: remote.version,
    isRemoteNew: remote.isNew,
    log: memory.log,
    swapped: memory.swapped,
    swapSides: () => setMemory((now) => ({ ...now, swapped: !now.swapped })),
    step,
    canUndoPoint: history.length > 0,
    undoPoint,
    changeSets,
    setOutcome,
    reset,
    undoText: undo?.text ?? null,
    takeBack,
    setPlayers,
    setCourt,
    setNote,
  };
}

export type Scorer = ReturnType<typeof useScorer>;
