import { useMemo, useState } from 'react';
import { Button } from '../../design/Button';
import { SelectField, Switch } from '../../design/Field';
import { IconCopy, IconLock, IconSort } from '../../design/icons';
import { Notice } from '../../design/Notice';
import { SectionHead } from '../../design/SectionHead';
import { EmptyState } from '../../design/States';
import { countText, getDateParts } from '../../design/tieView';
import { createEmptyDisciplines } from '../../domain/scoring';
import {
  DISCIPLINE_ORDER,
  type RankedRosterEntry,
  type StandardDisciplineCode,
  type Team,
  type TeamRoster,
  type Tie,
} from '../../types/domain';
import {
  applyAssignmentToDisciplines,
  autoSortLineup,
  createEmptyLineupAssignment,
  formatLineupForWhatsApp,
  swapHerrendoppel,
  validateLineup,
  type LineupAssignment,
  type LineupValidationResult,
} from '../../utils/lineupRules';
import { LineupSlots } from './LineupSlots';
import { PlayerPicks } from './PlayerPicks';

const NEEDED_MEN = 4;
const NEEDED_WOMEN = 2;

const byRank = (a: RankedRosterEntry, b: RankedRosterEntry) =>
  a.vrlRank - b.vrlRank || a.teamNumber - b.teamNumber;

/** The first four men and the first two women of the active list */
function getRegularIds(roster: TeamRoster | undefined): Set<string> {
  const active = (list: RankedRosterEntry[] = []) => list.filter((p) => p.aktiv);
  return new Set(
    [
      ...active(roster?.men).slice(0, NEEDED_MEN),
      ...active(roster?.women).slice(0, NEEDED_WOMEN),
    ].map((p) => p.id),
  );
}

function describeMissing(men: number, women: number): string {
  const missing = [
    men < NEEDED_MEN && countText(NEEDED_MEN - men, 'Herr', 'Herren'),
    women < NEEDED_WOMEN && countText(NEEDED_WOMEN - women, 'Dame', 'Damen'),
  ].filter(Boolean);
  return missing.length > 0
    ? `Für ein ganzes Spiel fehlen noch ${missing.join(' und ')}.`
    : 'Das reicht für ein ganzes Spiel.';
}

/** The rules of the league, checked after every change */
function LineupCheck({ validation }: { validation: LineupValidationResult }) {
  const { filledSlots, totalSlots, errors, issues, isValid } = validation;
  const places = `${filledSlots} von ${totalSlots} Plätzen sind besetzt.`;
  return (
    <section
      className="court-section"
      aria-labelledby="lineup-check"
      data-testid="lineup-compliance-banner"
    >
      <SectionHead id="lineup-check" title="Prüfung nach BLV-NRW" />
      <div className="court-pad pb-5" aria-live="polite">
        {filledSlots === 0 ? (
          <Notice title="Noch niemand eingetragen">
            <p>Die App prüft jede Eingabe sofort.</p>
          </Notice>
        ) : (
          <Notice
            kind={isValid ? 'ok' : 'error'}
            title={
              isValid
                ? filledSlots === totalSlots
                  ? 'Die Aufstellung ist richtig'
                  : 'Bis hier ist alles richtig'
                : countText(errors.length, 'Fehler', 'Fehler')
            }
          >
            <p>{places}</p>
            {issues.length > 0 && (
              <ul className="mt-2 grid gap-2">
                {issues.map((issue, i) => (
                  <li
                    key={`${issue.code}-${i}`}
                    className={issue.severity === 'error' ? 'font-semibold' : undefined}
                  >
                    {issue.message}
                  </li>
                ))}
              </ul>
            )}
          </Notice>
        )}
      </div>
    </section>
  );
}

interface LineupPlannerProps {
  team: Team;
  roster: TeamRoster | undefined;
  /** Teams of the same category, for players from a lower team */
  allTeams: Team[];
  rostersByTeamId: Map<string, TeamRoster>;
  teamTies: Tie[];
  isArchivedSeason: boolean;
  isCaptainUnlocked: boolean;
  onUnlockCaptain: (teamId: string) => void;
  onApplyToTie: (tie: Tie) => Promise<void>;
}

/**
 * Plans a lineup: who is there, who plays which game, does it follow the rules,
 * and where does it go. Use `key={team.id}`, so a new team starts empty.
 */
export function LineupPlanner({
  team,
  roster,
  allTeams,
  rostersByTeamId,
  teamTies,
  isArchivedSeason,
  isCaptainUnlocked,
  onUnlockCaptain,
  onApplyToTie,
}: LineupPlannerProps) {
  const [chosenIds, setChosenIds] = useState(() => getRegularIds(roster));
  const [showLower, setShowLower] = useState(false);
  const [showInactive, setShowInactive] = useState(false);
  const [assignment, setAssignment] = useState<LineupAssignment>(createEmptyLineupAssignment);
  const [wantedTieId, setWantedTieId] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const own = useMemo(
    () => ({ men: roster?.men ?? [], women: roster?.women ?? [] }),
    [roster],
  );
  const lower = useMemo(() => {
    const rosters = allTeams
      .filter((t) => t.category === team.category && t.number > team.number)
      .sort((a, b) => a.number - b.number)
      .flatMap((t) => rostersByTeamId.get(t.id) ?? []);
    return {
      men: rosters.flatMap((r) => r.men),
      women: rosters.flatMap((r) => r.women),
    };
  }, [team, allTeams, rostersByTeamId]);

  const playersById = useMemo(
    () =>
      new Map(
        [...own.men, ...own.women, ...lower.men, ...lower.women].map((p) => [p.id, p]),
      ),
    [own, lower],
  );
  const present = useMemo(
    () =>
      [...chosenIds]
        .flatMap((id) => playersById.get(id) ?? [])
        .sort(byRank),
    [chosenIds, playersById],
  );
  const men = present.filter((p) => p.gender === 'M');
  const women = present.filter((p) => p.gender === 'F');

  const validation = useMemo(
    () => validateLineup(assignment, team.number),
    [assignment, team.number],
  );

  // Matches that a captain can still fill in, the next one first
  const targets = useMemo(() => {
    const ahead = teamTies.filter((t) => t.status === 'scheduled' || t.status === 'live');
    return [...(ahead.length > 0 ? ahead : teamTies)].sort((a, b) =>
      a.scheduledAt.localeCompare(b.scheduledAt),
    );
  }, [teamTies]);
  const target = targets.find((t) => t.id === wantedTieId) ?? targets[0];

  const say = (text: string) => {
    setMessage(text);
    window.setTimeout(() => setMessage(null), 5000);
  };

  const togglePlayer = (player: RankedRosterEntry) => {
    const next = new Set(chosenIds);
    if (next.delete(player.id)) {
      // Who is not there cannot stand in the lineup
      setAssignment((prev) => {
        const cleaned = { ...prev };
        for (const code of DISCIPLINE_ORDER) {
          cleaned[code] = prev[code].map((p) => (p?.id === player.id ? null : p));
        }
        return cleaned;
      });
    } else {
      next.add(player.id);
    }
    setChosenIds(next);
  };

  const setSlot = (code: StandardDisciplineCode, slot: number, playerId: string) => {
    setAssignment((prev) => {
      const slots = [...prev[code]];
      slots[slot] = playersById.get(playerId) ?? null;
      return { ...prev, [code]: slots };
    });
  };

  const copyText = async () => {
    const when = target && getDateParts(target.scheduledAt);
    const text = formatLineupForWhatsApp({
      teamName: team.name,
      opponentName: target?.opponentName,
      matchDateLabel: when && `${when.short}, ${when.time} Uhr`,
      assignment,
      validation,
    });
    try {
      await navigator.clipboard.writeText(text);
      say('Der Text ist kopiert. Füge ihn in WhatsApp ein.');
    } catch {
      window.prompt('Text für WhatsApp kopieren:', text);
    }
  };

  const applyToTie = async () => {
    if (!target) return;
    setSaving(true);
    try {
      const games = createEmptyDisciplines().map(
        (empty) => target.disciplines.find((d) => d.code === empty.code) ?? empty,
      );
      await onApplyToTie({
        ...target,
        disciplines: applyAssignmentToDisciplines(games, assignment, target.isHome),
      });
      say(
        `Die Aufstellung steht im Spielbericht gegen ${target.opponentName}.${
          validation.filledSlots < validation.totalSlots
            ? ' Leere Plätze blieben dort unverändert.'
            : ''
        }`,
      );
    } finally {
      setSaving(false);
    }
  };

  if (own.men.length === 0 && own.women.length === 0) {
    return (
      <div className="court-section">
        <EmptyState title="Ohne Kader kein Plan">
          <p>Für {team.shortName} ist kein Kader gespeichert.</p>
        </EmptyState>
      </div>
    );
  }

  const visible = (list: RankedRosterEntry[]) =>
    showInactive ? list : list.filter((p) => p.aktiv);
  const picks = { chosenIds, onToggle: togglePlayer };
  const hasLower = lower.men.length + lower.women.length > 0;
  const isEmpty = validation.filledSlots === 0;

  return (
    <div className="court-split">
      <section className="court-section" aria-labelledby="who-is-there">
        <SectionHead
          id="who-is-there"
          title="Wer ist dabei?"
          action={
            <span className="flex flex-wrap gap-2">
              <Button kind="line" onClick={() => setChosenIds(getRegularIds(roster))}>
                Stammspieler
              </Button>
              <Button
                kind="line"
                onClick={() => {
                  setChosenIds(new Set());
                  setAssignment(createEmptyLineupAssignment());
                }}
              >
                Leeren
              </Button>
            </span>
          }
        />
        <div className="court-pad grid gap-5 pb-6">
          <p>
            Tippe auf jeden, der spielen kann. Dabei sind{' '}
            {countText(men.length, 'Herr', 'Herren')} und{' '}
            {countText(women.length, 'Dame', 'Damen')}.{' '}
            {describeMissing(men.length, women.length)}
          </p>
          <PlayerPicks title="Herren" players={visible(own.men)} {...picks} />
          <PlayerPicks title="Damen" players={visible(own.women)} {...picks} />
          {showLower && (
            <>
              <PlayerPicks
                title="Herren aus tieferen Mannschaften"
                players={visible(lower.men)}
                {...picks}
              />
              <PlayerPicks
                title="Damen aus tieferen Mannschaften"
                players={visible(lower.women)}
                {...picks}
              />
            </>
          )}
          <div className="grid justify-items-start">
            {hasLower && (
              <Switch checked={showLower} onChange={setShowLower}>
                Ersatz aus tieferen Mannschaften
              </Switch>
            )}
            <Switch checked={showInactive} onChange={setShowInactive}>
              Auch nicht aktive zeigen
            </Switch>
          </div>
        </div>
      </section>

      <div className="court-side">
        <section className="court-section" aria-labelledby="who-plays-what">
          <SectionHead
            id="who-plays-what"
            title="Wer spielt was?"
            action={
              <Button
                kind="line"
                icon={<IconSort />}
                onClick={() => {
                  setAssignment(autoSortLineup);
                  say('HD und HE stehen jetzt in der Reihenfolge der Rangliste.');
                }}
              >
                Nach Rang ordnen
              </Button>
            }
          />
          <div className="court-pad pb-6">
            <LineupSlots
              assignment={assignment}
              validation={validation}
              men={men}
              women={women}
              teamNumber={team.number}
              onChange={setSlot}
              onSwapHd={() => setAssignment(swapHerrendoppel)}
            />
          </div>
        </section>
        <LineupCheck validation={validation} />
      </div>

      <section className="court-section" aria-labelledby="lineup-target">
        <SectionHead id="lineup-target" title="Für welches Spiel?" />
        <div className="court-pad grid gap-4 pb-6">
          <SelectField
            id="planner-target-tie"
            label="Spiel"
            hideLabel
            className="max-w-md"
            value={target?.id ?? ''}
            disabled={!target}
            onChange={(event) => setWantedTieId(event.target.value)}
          >
            {targets.length === 0 && <option value="">Kein Spiel gespeichert</option>}
            {targets.map((t) => {
              const when = getDateParts(t.scheduledAt);
              return (
                <option key={t.id} value={t.id}>
                  {when.short}, {when.time} Uhr, {t.isHome ? 'gegen' : 'bei'} {t.opponentName}
                </option>
              );
            })}
          </SelectField>
          <div className="flex flex-wrap gap-3">
            {!isArchivedSeason && (
              <Button
                icon={isCaptainUnlocked ? undefined : <IconLock />}
                disabled={isCaptainUnlocked && (saving || !target || isEmpty)}
                onClick={() =>
                  isCaptainUnlocked ? void applyToTie() : onUnlockCaptain(team.id)
                }
              >
                {saving ? 'Wird übernommen' : 'In den Spielbericht'}
              </Button>
            )}
            <Button
              kind="line"
              icon={<IconCopy />}
              disabled={isEmpty}
              onClick={() => void copyText()}
            >
              Für WhatsApp kopieren
            </Button>
          </div>
          <p role="status" className="min-h-6 font-semibold">
            {message}
          </p>
        </div>
      </section>
    </div>
  );
}
