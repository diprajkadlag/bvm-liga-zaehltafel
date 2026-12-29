import { useCallback, useMemo, useState } from 'react';
import { Tabs } from '../../design/Choice';
import { IconCheck } from '../../design/icons';
import {
  DISCIPLINE_META,
  type DisciplineMatch,
  type Team,
  type TeamRoster,
} from '../../types/domain';
import { getCustomNameNotes } from './lineupWords';
import { NameBoard } from './NameBoard';
import { ScorerCount } from './ScorerCount';
import { ScorerEnter } from './ScorerEnter';
import { ScorerMore } from './ScorerMore';
import type { Side, SideNames } from './scoreWords';
import { Stage } from './Stage';
import { useScorer } from './useScorer';

interface CourtScorerDrawerProps {
  discipline: DisciplineMatch;
  homeTeamName: string;
  awayTeamName: string;
  isHomeBvm: boolean;
  bvmTeam?: Team;
  allTeams?: Team[];
  rostersByTeamId?: Map<string, TeamRoster>;
  /** The final result comes from turnier.de. The scorer asks once before it changes it. */
  isOfficialResult?: boolean;
  /** Gives back a short text when the entry was not saved or not sent. */
  onSave: (next: DisciplineMatch) => Promise<string | void>;
  onClose: () => void;
}

type ScorerView = 'count' | 'enter' | 'players' | 'more';

const SCORER_TABS: readonly { value: ScorerView; label: string }[] = [
  { value: 'count', label: 'Zählen' },
  { value: 'enter', label: 'Eingeben' },
  { value: 'players', label: 'Spieler' },
  { value: 'more', label: 'Mehr' },
];

const COURTS = [1, 2, 3, 4, 5, 6, 7, 8] as const;

/**
 * Full-screen scorer for one discipline. Four views:
 * - Zählen: two huge Zähltafel cards for one-thumb counting, -1 and Undo
 * - Eingeben: direct set entry with number wall or keyboard
 * - Spieler: pick players from roster or type custom names
 * - Mehr: retirement, walkover, note, reset
 */
export function CourtScorerDrawer({
  discipline,
  homeTeamName,
  awayTeamName,
  isHomeBvm,
  bvmTeam,
  allTeams = [],
  rostersByTeamId,
  isOfficialResult = false,
  onSave,
  onClose,
}: CourtScorerDrawerProps) {
  const meta = DISCIPLINE_META[discipline.code];
  const [view, setView] = useState<ScorerView>('count');
  const [enterDirty, setEnterDirty] = useState(false);

  const memoryKey = `bvm_zaehl_scorer_${discipline.code}_${homeTeamName}_${awayTeamName}`;
  const scorer = useScorer(discipline, onSave, memoryKey, isOfficialResult);
  const { draft, saveState, saveProblem, hasUnsavedInvalid, isRemoteNew } = scorer;

  const names: SideNames = useMemo(
    () => ({
      home: isHomeBvm ? (bvmTeam?.shortName ?? homeTeamName) : homeTeamName,
      away: !isHomeBvm ? (bvmTeam?.shortName ?? awayTeamName) : awayTeamName,
    }),
    [isHomeBvm, bvmTeam?.shortName, homeTeamName, awayTeamName],
  );

  const hasUnsaved = enterDirty || hasUnsavedInvalid;

  const requestClose = useCallback(() => {
    if (
      hasUnsaved &&
      !window.confirm(
        'Das Satzergebnis ist nicht gültig und deshalb nicht gespeichert. Trotzdem schließen?',
      )
    ) {
      return;
    }
    onClose();
  }, [hasUnsaved, onClose]);

  const statusInfo = (() => {
    if (isRemoteNew) {
      return { text: 'Von anderem Gerät aktualisiert', state: 'saved' as const };
    }
    if (hasUnsaved) {
      return { text: 'Noch nicht gespeichert', state: 'unsaved' as const };
    }
    if (saveProblem) {
      return { text: saveProblem, state: 'unsaved' as const };
    }
    if (saveState === 'saving') {
      return { text: 'Speichert', state: 'saving' as const };
    }
    if (saveState === 'saved') {
      return {
        text: (
          <>
            <IconCheck />
            <span>Gespeichert</span>
          </>
        ),
        state: 'saved' as const,
      };
    }
    return { text: meta.shortLabel, state: 'idle' as const };
  })();

  const bvmSide: Side = isHomeBvm ? 'home' : 'away';
  const oppSide: Side = isHomeBvm ? 'away' : 'home';
  const bvmDupNotes = useMemo(
    () => getCustomNameNotes([draft], bvmSide, [], [draft.code], false),
    [draft, bvmSide],
  );
  const oppDupNotes = useMemo(
    () => getCustomNameNotes([draft], oppSide, [], [draft.code], false),
    [draft, oppSide],
  );

  const handleCourtChange = (raw: string) => {
    const num = raw ? Number(raw) : undefined;
    scorer.setCourt(num && num >= 1 && num <= 16 ? num : undefined);
  };

  return (
    <Stage
      title={meta.fullLabel}
      status={statusInfo.text}
      statusState={statusInfo.state}
      onClose={requestClose}
      controls={
        <select
          aria-label="Feld"
          className="stage-select"
          value={draft.court ?? ''}
          onChange={(e) => handleCourtChange(e.target.value)}
        >
          <option value="">Feld –</option>
          {COURTS.map((n) => (
            <option key={n} value={n}>
              Feld {n}
            </option>
          ))}
        </select>
      }
      tabs={
        <Tabs
          label="Eingabeart"
          options={SCORER_TABS}
          value={view}
          onChange={setView}
          fit
        />
      }
    >
      {view === 'count' && (
        <ScorerCount
          scorer={scorer}
          names={names}
          isHomeBvm={isHomeBvm}
          onDone={requestClose}
        />
      )}

      {view === 'enter' && (
        <ScorerEnter
          key={scorer.remoteVersion}
          scorer={scorer}
          names={names}
          isHomeBvm={isHomeBvm}
          onDirtyChange={setEnterDirty}
          onDone={requestClose}
        />
      )}

      {view === 'players' && (
        <NameBoard
          matches={[draft]}
          sides={
            isHomeBvm
              ? [
                  { side: 'home', title: `Heim, ${homeTeamName}` },
                  { side: 'away', title: `Gast, ${awayTeamName}` },
                ]
              : [
                  { side: 'away', title: `Gast, ${awayTeamName}` },
                  { side: 'home', title: `Heim, ${homeTeamName}` },
                ]
          }
          source={{ isHomeBvm, bvmTeam, allTeams, rostersByTeamId }}
          notes={bvmDupNotes}
          opponentNotes={oppDupNotes}
          onChange={(_code, side, playerNames) => scorer.setPlayers(side, playerNames)}
        />
      )}

      {view === 'more' && <ScorerMore scorer={scorer} names={names} />}
    </Stage>
  );
}
