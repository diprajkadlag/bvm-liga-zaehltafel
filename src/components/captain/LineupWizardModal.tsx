import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../../design/Button';
import { Tabs } from '../../design/Choice';
import {
  IconAlert,
  IconCheck,
  IconChevronDown,
  IconSort,
} from '../../design/icons';
import { Notice } from '../../design/Notice';
import {
  DISCIPLINE_META,
  getDisciplineOrderForTie,
  type DisciplineCode,
  type DisciplineMatch,
  type Team,
  type TeamRoster,
} from '../../types/domain';
import {
  applyAutoSortToDisciplines,
  describeLineupCheck,
  UNCHECKED_RULES_NOTE,
  validateDisciplineLineupFromNames,
} from '../../utils/lineupRules';
import { getCustomNameNotes, getRuleNotes } from './lineupWords';
import { NameBoard, type TypedCommitResult } from './NameBoard';
import { playersKey } from './namePool';
import type { Side } from './scoreWords';
import { Stage } from './Stage';

interface LineupWizardModalProps {
  disciplines: DisciplineMatch[];
  homeTeamName: string;
  awayTeamName: string;
  opponentName: string;
  isHomeBvm: boolean;
  bvmTeam?: Team;
  allTeams: Team[];
  rostersByTeamId: Map<string, TeamRoster>;
  opponentSlotsFromGuest: Set<DisciplineCode>;
  /** Off after the end of a match: nobody can change its lineup any more */
  checkRules?: boolean;
  /** Gives back `false` when nothing was saved. Then the wizard stays open. */
  onSaveAll: (nextDisciplines: DisciplineMatch[]) => Promise<boolean | void>;
  onClose: () => void;
}

type LineupView = 'all' | 'step' | 'opponent';

const LINEUP_TABS: readonly { value: LineupView; label: string }[] = [
  { value: 'all', label: 'Alle Spiele' },
  { value: 'step', label: 'Einzeln' },
  { value: 'opponent', label: 'Gegner' },
];

/** Compares two player lists slot by slot; missing slots count as empty. */
function hasSameNames(a: string[], b: string[]): boolean {
  return Array.from({ length: Math.max(a.length, b.length) }).every(
    (_, i) => (a[i] ?? '').trim() === (b[i] ?? '').trim(),
  );
}

/**
 * Full-screen lineup editor for all 8 (or 6 Mini) disciplines.
 * Works with one thumb either across all games at once or step by step,
 * checks BLV-NRW ranking rules live, and asks before discarding unsaved edits.
 */
export function LineupWizardModal({
  disciplines,
  homeTeamName,
  awayTeamName,
  opponentName,
  isHomeBvm,
  bvmTeam,
  allTeams,
  rostersByTeamId,
  opponentSlotsFromGuest,
  checkRules = true,
  onSaveAll,
  onClose,
}: LineupWizardModalProps) {
  const order = useMemo(
    () => getDisciplineOrderForTie(disciplines, bvmTeam?.scoringFormat),
    [disciplines, bvmTeam?.scoringFormat],
  );
  const bvmSide: Side = isHomeBvm ? 'home' : 'away';
  const oppSide: Side = isHomeBvm ? 'away' : 'home';
  const bvmKey = playersKey(bvmSide);
  const bvmTeamLabel = bvmTeam?.shortName ?? (isHomeBvm ? homeTeamName : awayTeamName);

  const [draft, setDraft] = useState<DisciplineMatch[]>(() =>
    order.map((code) => {
      const meta = DISCIPLINE_META[code];
      const existing = disciplines.find((d) => d.code === code);
      return {
        code,
        court: existing?.court,
        homePlayers: Array.from(
          { length: meta.playerSlots },
          (_, i) => existing?.homePlayers[i] ?? '',
        ),
        awayPlayers: Array.from(
          { length: meta.playerSlots },
          (_, i) => existing?.awayPlayers[i] ?? '',
        ),
        sets: existing?.sets.map((s) => ({ ...s })) ?? [],
        outcome: existing?.outcome ?? 'pending',
        note: existing?.note,
        updatedAt: existing?.updatedAt,
      };
    }),
  );
  // Lineup when the screen opened: separates local edits from concurrent remote edits
  const [initialDraft] = useState(draft);
  const [view, setView] = useState<LineupView>('all');
  const [stepIdx, setStepIdx] = useState(0);
  const [typedQuery, setTypedQuery] = useState('');
  const [showCheck, setShowCheck] = useState(false);
  const [saving, setSaving] = useState(false);

  const boardRef = useRef<HTMLDivElement>(null);
  const stepTitleRef = useRef<HTMLHeadingElement>(null);
  const commitTypedRef = useRef<(() => TypedCommitResult) | null>(null);

  const isDirty = useMemo(
    () =>
      typedQuery.trim() !== '' ||
      draft.some((d, i) => {
        const init = initialDraft[i];
        if (!init) return true;
        return (
          !hasSameNames(d.homePlayers, init.homePlayers) ||
          !hasSameNames(d.awayPlayers, init.awayPlayers)
        );
      }),
    [typedQuery, draft, initialDraft],
  );

  // A new step starts at its top, and a screen reader reads its name
  const shownStepRef = useRef(`${view}-${stepIdx}`);
  useEffect(() => {
    const key = `${view}-${stepIdx}`;
    if (shownStepRef.current === key) return;
    shownStepRef.current = key;
    if (boardRef.current) boardRef.current.scrollTop = 0;
    if (view === 'step') {
      stepTitleRef.current?.focus({ preventScroll: true });
    }
  }, [stepIdx, view]);

  const filledBvmCount = useMemo(
    () => draft.filter((d) => d[bvmKey].every((name) => name.trim().length > 0)).length,
    [draft, bvmKey],
  );

  const ruleCheck = useMemo(() => {
    if (!bvmTeam || !checkRules) return null;
    const validation = validateDisciplineLineupFromNames(
      draft,
      isHomeBvm,
      bvmTeam.number,
      bvmTeam.id,
      rostersByTeamId,
      allTeams,
    );
    const { tone, title } = describeLineupCheck(validation);
    if (tone === 'empty') return null;
    // A game can start on another phone while the wizard is open
    const current = draft.map((d) => {
      const latest = disciplines.find((o) => o.code === d.code);
      return latest ? { ...d, sets: latest.sets, outcome: latest.outcome } : d;
    });
    const sorted = applyAutoSortToDisciplines(
      current,
      isHomeBvm,
      bvmTeam.id,
      rostersByTeamId,
      allTeams,
    );
    return {
      validation,
      tone,
      title,
      issues: validation.issues,
      sortedDraft: sorted === current ? null : sorted,
    };
  }, [
    draft,
    disciplines,
    isHomeBvm,
    bvmTeam,
    checkRules,
    rostersByTeamId,
    allTeams,
  ]);

  const bvmNotes = useMemo(() => {
    const ruleNotes = getRuleNotes(ruleCheck?.validation ?? null, order);
    const customNotes = getCustomNameNotes(draft, bvmSide, ruleNotes, order, true);
    return [...ruleNotes, ...customNotes];
  }, [ruleCheck?.validation, order, draft, bvmSide]);

  const oppNotes = useMemo(
    () => getCustomNameNotes(draft, oppSide, [], order, false),
    [draft, oppSide, order],
  );

  const errorNotes = useMemo(() => bvmNotes.filter((n) => n.isError), [bvmNotes]);
  const canAutoSort = ruleCheck?.sortedDraft !== null && ruleCheck?.sortedDraft !== undefined;

  const handleSortOrder = () => {
    if (!ruleCheck?.sortedDraft) return;
    setDraft(ruleCheck.sortedDraft);
  };

  const handleChange = (code: DisciplineCode, side: Side, names: string[]) => {
    const key = playersKey(side);
    setDraft((prev) => prev.map((d) => (d.code === code ? { ...d, [key]: names } : d)));
  };

  const commitTypedBeforeAction = (): DisciplineMatch[] | null => {
    const result = commitTypedRef.current?.();
    if (!result) return draft;
    if (!result.ok) return null;
    if (!result.updated) return draft;
    const { code, side, names } = result.updated;
    const key = playersKey(side);
    return draft.map((d) => (d.code === code ? { ...d, [key]: names } : d));
  };

  const goToStep = (nextIdx: number) => {
    if (!commitTypedBeforeAction()) return;
    setStepIdx(Math.max(0, Math.min(draft.length - 1, nextIdx)));
  };

  const changeView = (nextView: LineupView) => {
    if (nextView === view) return;
    if (!commitTypedBeforeAction()) return;
    setView(nextView);
  };

  const handleSave = async () => {
    const complete = commitTypedBeforeAction();
    if (!complete) return;
    setSaving(true);
    const nowIso = new Date().toISOString();
    // Save names only; preserve latest sets, outcome, court and note from the tie
    const stamped = complete.map((d, idx) => {
      const latest = disciplines.find((o) => o.code === d.code) ?? d;
      const initial = initialDraft[idx]!;
      const homePlayers = hasSameNames(d.homePlayers, initial.homePlayers)
        ? latest.homePlayers
        : d.homePlayers;
      const awayPlayers = hasSameNames(d.awayPlayers, initial.awayPlayers)
        ? latest.awayPlayers
        : d.awayPlayers;
      const changed =
        !hasSameNames(homePlayers, latest.homePlayers) ||
        !hasSameNames(awayPlayers, latest.awayPlayers);
      return changed
        ? { ...latest, homePlayers, awayPlayers, updatedAt: nowIso }
        : latest;
    });
    try {
      if ((await onSaveAll(stamped)) !== false) onClose();
    } finally {
      setSaving(false);
    }
  };

  const requestClose = useCallback(() => {
    if (
      isDirty &&
      !window.confirm(
        'Die Aufstellung ist noch nicht gespeichert. Änderungen verwerfen?',
      )
    ) {
      return;
    }
    onClose();
  }, [isDirty, onClose]);

  const activeDisc = draft[stepIdx] ?? draft[0]!;
  const activeCode = activeDisc.code;
  const activeMeta = DISCIPLINE_META[activeCode];

  const statusText = [
    `${filledBvmCount} von ${order.length} besetzt`,
    isDirty ? 'ungespeichert' : null,
  ]
    .filter(Boolean)
    .join(', ');

  const checkPanel = ruleCheck && showCheck && (
    <div className="lineup-summary" role={ruleCheck.tone === 'error' ? 'alert' : 'status'}>
      <Notice
        kind={ruleCheck.tone === 'ok' ? 'ok' : 'error'}
        title={ruleCheck.title}
      >
        {ruleCheck.issues.length > 0 && (
          <ul className="grid gap-1">
            {ruleCheck.issues.map((issue, idx) => (
              <li key={`${issue.code}-${idx}`}>{issue.message}</li>
            ))}
          </ul>
        )}
        <p className="mt-2">{UNCHECKED_RULES_NOTE}</p>
        {ruleCheck.sortedDraft && (
          <Button className="mt-3" icon={<IconSort />} onClick={handleSortOrder}>
            Auto-Sortieren
          </Button>
        )}
      </Notice>
    </div>
  );

  const stepRail = (
    <div className="step-rail" role="navigation" aria-label="Disziplinen">
      {draft.map((d, idx) => {
        const done = d[bvmKey].every((p) => p.trim().length > 0);
        const hasError = errorNotes.some((n) => n.codes.includes(d.code));
        return (
          <button
            key={d.code}
            type="button"
            className="step-rail__btn"
            aria-current={idx === stepIdx ? 'step' : undefined}
            data-done={done || undefined}
            onClick={() => goToStep(idx)}
          >
            {hasError ? <IconAlert /> : done ? <IconCheck /> : null}
            <span>{DISCIPLINE_META[d.code].shortLabel}</span>
          </button>
        );
      })}
    </div>
  );

  const visibleMatches = view === 'step' ? [activeDisc] : draft;
  const visibleSides =
    view === 'all'
      ? [{ side: bvmSide, title: bvmTeamLabel }]
      : view === 'opponent'
        ? [{ side: oppSide, title: opponentName }]
        : [
            { side: bvmSide, title: bvmTeamLabel },
            { side: oppSide, title: opponentName },
          ];
  const visibleBvmNotes =
    view === 'step'
      ? bvmNotes
          .filter((n) => n.codes.includes(activeCode))
          .map((n) => ({ ...n, code: activeCode }))
      : bvmNotes;

  return (
    <Stage
      title="Aufstellung"
      status={statusText}
      statusState={errorNotes.length > 0 || isDirty ? 'unsaved' : 'idle'}
      onClose={requestClose}
      tabs={
        <Tabs
          label="Ansicht der Aufstellung"
          options={LINEUP_TABS}
          value={view}
          onChange={changeView}
          fit
        />
      }
      footer={
        <>
          {view === 'step' ? (
            <div className="lineup-step-nav">
              <Button
                kind="line"
                disabled={stepIdx === 0}
                onClick={() => goToStep(stepIdx - 1)}
              >
                Zurück
              </Button>
              <Button
                kind="line"
                disabled={stepIdx >= draft.length - 1}
                onClick={() => goToStep(stepIdx + 1)}
              >
                Weiter
              </Button>
            </div>
          ) : canAutoSort ? (
            <Button kind="line" icon={<IconSort />} onClick={handleSortOrder}>
              Auto-Sortieren
            </Button>
          ) : (
            <span className="t-small t-quiet">
              {filledBvmCount === order.length
                ? `Alle ${order.length} Spiele besetzt`
                : `Noch ${order.length - filledBvmCount} von ${order.length} offen`}
            </span>
          )}

          <Button
            kind="bvm"
            icon={<IconCheck />}
            disabled={saving}
            onClick={() => void handleSave()}
          >
            {saving ? 'Speichert' : 'Aufstellung speichern'}
          </Button>
        </>
      }
    >
      <div className="lineup-stage-body">
        <div className="lineup-stage-top">
          {ruleCheck && (
            <div className="lineup-check-bar">
              <button
                type="button"
                className="lineup-check-btn"
                data-tone={ruleCheck.tone}
                aria-expanded={showCheck}
                onClick={() => setShowCheck((prev) => !prev)}
              >
                {ruleCheck.tone === 'ok' ? <IconCheck /> : <IconAlert />}
                <span className="lineup-check-btn__label">{ruleCheck.title}</span>
                <IconChevronDown />
              </button>
            </div>
          )}
          {checkPanel}
          {view === 'step' && <div className="step-rail-bar">{stepRail}</div>}
        </div>
        <NameBoard
          key={view === 'step' ? `step-${activeCode}` : view}
          matches={visibleMatches}
          allMatches={draft}
          sides={visibleSides}
          source={{ isHomeBvm, bvmTeam, allTeams, rostersByTeamId }}
          notes={visibleBvmNotes}
          opponentNotes={oppNotes}
          fromGuest={opponentSlotsFromGuest}
          compact={view !== 'step'}
          stepTitle={view === 'step' ? activeMeta.fullLabel : undefined}
          stepTitleRef={stepTitleRef}
          boardRef={boardRef}
          commitRef={commitTypedRef}
          onQueryChange={setTypedQuery}
          onChange={handleChange}
          onRepair={canAutoSort ? handleSortOrder : undefined}
        />
      </div>
    </Stage>
  );
}
