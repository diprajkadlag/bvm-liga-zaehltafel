import { useEffect, useMemo, useState } from 'react';
import { Button } from '../../design/Button';
import { SelectField, Switch } from '../../design/Field';
import { IconCopy, IconLock, IconSort } from '../../design/icons';
import { Notice } from '../../design/Notice';
import { SectionHead } from '../../design/SectionHead';
import { EmptyState } from '../../design/States';
import { countText, getDateParts } from '../../design/tieView';
import { createEmptyDisciplines } from '../../domain/scoring';
import { isCurrentOrAhead } from '../../domain/tieStatus';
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
  describeLineupCheck,
  formatLineupForWhatsApp,
  lookupRosterPlayerByName,
  lowerTeamsOf,
  swapHerrendoppel,
  UNCHECKED_RULES_NOTE,
  validateLineup,
  type LineupAssignment,
  type LineupValidationResult,
} from '../../utils/lineupRules';
import { copyText } from '../../utils/shareLink';
import { LineupSlots } from './LineupSlots';
import { PlayerPicks } from './PlayerPicks';

const NEEDED_MEN = 4;
const NEEDED_WOMEN = 2;

interface StoredPlan {
  selected: string[];
  lineup: Partial<Record<StandardDisciplineCode, string[]>>;
}

function readPlan(key: string): StoredPlan | null {
  try {
    const plan = JSON.parse(localStorage.getItem(key) ?? 'null') as StoredPlan | null;
    return Array.isArray(plan?.selected) && plan.lineup ? plan : null;
  } catch {
    return null;
  }
}

function describeMissing(men: number, women: number, isYouth: boolean): string {
  const missing = [
    men < NEEDED_MEN &&
      countText(
        NEEDED_MEN - men,
        isYouth ? 'Junge' : 'Herr',
        isYouth ? 'Jungen' : 'Herren',
      ),
    women < NEEDED_WOMEN &&
      countText(
        NEEDED_WOMEN - women,
        isYouth ? 'Mädchen' : 'Dame',
        isYouth ? 'Mädchen' : 'Damen',
      ),
  ].filter(Boolean);
  return missing.length > 0
    ? `Für ein ganzes Spiel fehlen noch ${missing.join(' und ')}.`
    : 'Das reicht für ein ganzes Spiel.';
}

/** The rules of the league, checked after every change */
function LineupCheck({ validation }: { validation: LineupValidationResult }) {
  const check = describeLineupCheck(validation);
  const { filledSlots, totalSlots, issues } = validation;
  const places = `${filledSlots} von ${totalSlots} Plätzen sind besetzt.`;
  return (
    <section
      className="court-section"
      aria-labelledby="lineup-check"
      data-testid="lineup-compliance-banner"
    >
      <SectionHead id="lineup-check" title="Prüfung nach BLV-NRW" />
      <div className="court-pad pb-5" aria-live="polite">
        {check.tone === 'empty' ? (
          <Notice title={check.title}>
            <p>Die App prüft jede Eingabe sofort.</p>
          </Notice>
        ) : (
          <Notice
            kind={check.tone === 'ok' ? 'ok' : 'error'}
            title={check.title}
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
            <p className="t-small t-quiet mt-2">{UNCHECKED_RULES_NOTE}</p>
          </Notice>
        )}
      </div>
    </section>
  );
}

interface LineupPlannerProps {
  team: Team;
  roster: TeamRoster | undefined;
  /** All teams of the club, for lower-team substitutes and youth team order */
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
 * and where does it go. Each team keeps its own stored plan per season.
 */
export function LineupPlanner(props: LineupPlannerProps) {
  const { team, roster } = props;
  if (!roster || (roster.men.length === 0 && roster.women.length === 0)) {
    return (
      <div className="court-section">
        <EmptyState title="Ohne Meldeliste kein Plan">
          <p>Für {team.shortName} ist keine Meldeliste gespeichert.</p>
        </EmptyState>
      </div>
    );
  }
  const planKey = `bvm_zaehl_plan_${roster.season}_${team.id}`;
  return (
    <LineupPlannerBody
      key={planKey}
      {...props}
      planKey={planKey}
      roster={roster}
    />
  );
}

function LineupPlannerBody({
  planKey,
  team,
  roster,
  allTeams,
  rostersByTeamId,
  teamTies,
  isArchivedSeason,
  isCaptainUnlocked,
  onUnlockCaptain,
  onApplyToTie,
}: LineupPlannerProps & {
  planKey: string;
  roster: TeamRoster;
}) {
  const [plan, setPlan] = useState(() => readPlan(planKey));
  const [showLower, setShowLower] = useState(false);
  const [showInactive, setShowInactive] = useState(false);
  const [wantedTieId, setWantedTieId] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(null), 4000);
    return () => window.clearTimeout(timer);
  }, [message]);

  const defaultPlayers = useMemo(
    () => [
      ...roster.men.filter((p) => p.aktiv).slice(0, NEEDED_MEN),
      ...roster.women.filter((p) => p.aktiv).slice(0, NEEDED_WOMEN),
    ],
    [roster],
  );

  const { selected, assignment } = useMemo(() => {
    const find = (name = '') =>
      lookupRosterPlayerByName(name, team.id, rostersByTeamId, allTeams);
    const lineup = createEmptyLineupAssignment();
    for (const code of DISCIPLINE_ORDER) {
      lineup[code] = lineup[code].map((_, i) => find(plan?.lineup[code]?.[i]));
    }
    return {
      selected: plan
        ? plan.selected.flatMap((name) => find(name) ?? [])
        : defaultPlayers,
      assignment: lineup,
    };
  }, [plan, defaultPlayers, team.id, rostersByTeamId, allTeams]);

  const savePlan = (players: RankedRosterEntry[], lineup: LineupAssignment) => {
    const next: StoredPlan = {
      selected: [...new Set(players.map((p) => p.name))],
      lineup: Object.fromEntries(
        DISCIPLINE_ORDER.map((code) => [
          code,
          lineup[code].map((p) => p?.name ?? ''),
        ]),
      ),
    };
    setPlan(next);
    try {
      localStorage.setItem(planKey, JSON.stringify(next));
    } catch {
      // Without storage the plan stays until the captain leaves this tab
    }
  };

  const lower = useMemo(() => {
    const rosters = lowerTeamsOf(team, allTeams).flatMap(
      (t) => rostersByTeamId.get(t.id) ?? [],
    );
    return {
      men: rosters.flatMap((r) => r.men),
      women: rosters.flatMap((r) => r.women),
    };
  }, [team, allTeams, rostersByTeamId]);

  const [men, women] = useMemo(() => {
    const sorted = [...selected].sort(
      (a, b) => a.vrlRank - b.vrlRank || a.teamNumber - b.teamNumber,
    );
    return [
      sorted.filter((p) => p.gender === 'M'),
      sorted.filter((p) => p.gender === 'F'),
    ] as const;
  }, [selected]);

  const chosenNames = useMemo(
    () => new Set(selected.map((p) => p.name)),
    [selected],
  );

  const validation = useMemo(
    () => validateLineup(assignment, team.number, team, allTeams),
    [assignment, team, allTeams],
  );

  // Matches that a captain can still fill in; prefer the next match from now on
  const targets = useMemo(() => {
    const ahead = teamTies.filter(
      (t) => t.status === 'scheduled' || t.status === 'live',
    );
    return [...(ahead.length > 0 ? ahead : teamTies)].sort((a, b) =>
      a.scheduledAt.localeCompare(b.scheduledAt),
    );
  }, [teamTies]);

  const target = useMemo(() => {
    const explicit = targets.find((t) => t.id === wantedTieId);
    if (explicit) return explicit;
    return targets.find((t) => isCurrentOrAhead(t)) ?? targets[0];
  }, [targets, wantedTieId]);

  const togglePlayer = (player: RankedRosterEntry) => {
    if (!chosenNames.has(player.name)) {
      savePlan([...selected, player], assignment);
      return;
    }
    const lineup = { ...assignment };
    for (const code of DISCIPLINE_ORDER) {
      lineup[code] = lineup[code].map((p) =>
        p?.name === player.name ? null : p,
      );
    }
    savePlan(
      selected.filter((p) => p.name !== player.name),
      lineup,
    );
  };

  const setSlot = (
    code: StandardDisciplineCode,
    slot: number,
    playerId: string,
  ) => {
    const picked = selected.find((p) => p.id === playerId) ?? null;
    savePlan(selected, {
      ...assignment,
      [code]: assignment[code].map((p, i) => (i === slot ? picked : p)),
    });
  };

  const handleSelectDefaults = () => {
    const planned = Object.values(assignment)
      .flat()
      .filter((p): p is RankedRosterEntry => p !== null);
    savePlan([...defaultPlayers, ...planned], assignment);
  };

  const handleClearAll = () => savePlan([], createEmptyLineupAssignment());

  const handleCopyWhatsApp = async () => {
    const when = target && getDateParts(target.scheduledAt);
    const text = formatLineupForWhatsApp({
      teamName: team.name,
      opponentName: target?.opponentName,
      matchDateLabel: when && `${when.short}, ${when.time} Uhr`,
      assignment,
      validation,
    });
    if (await copyText(text, 'Text für WhatsApp kopieren:')) {
      setMessage('Aufstellung für WhatsApp in die Zwischenablage kopiert!');
    }
  };

  const applyToTie = async () => {
    if (!target) return;
    const hasResults = target.disciplines.some(
      (d) => d.sets.length > 0 || d.outcome !== 'pending',
    );
    if (
      hasResults &&
      !window.confirm(
        'Diese Begegnung hat schon Ergebnisse. Die Namen dort trotzdem ersetzen?',
      )
    ) {
      return;
    }
    setSaving(true);
    try {
      const games = createEmptyDisciplines().map(
        (empty) => target.disciplines.find((d) => d.code === empty.code) ?? empty,
      );
      await onApplyToTie({
        ...target,
        disciplines: applyAssignmentToDisciplines(games, assignment, target.isHome),
      });
      setMessage(
        `Aufstellung in Spielbericht übernommen (${target.opponentName}).${
          validation.filledSlots < validation.totalSlots
            ? ' Leere Plätze blieben dort unverändert.'
            : ''
        }`,
      );
    } finally {
      setSaving(false);
    }
  };

  const visible = (list: RankedRosterEntry[]) =>
    showInactive ? list : list.filter((p) => p.aktiv);
  const picks = { chosenNames, onToggle: togglePlayer };
  const hasLower = lower.men.length + lower.women.length > 0;
  const isEmpty = validation.filledSlots === 0;
  const isYouth = team.category === 'jugend';
  const menLabel = isYouth ? 'Jungen' : 'Herren';
  const womenLabel = isYouth ? 'Mädchen' : 'Damen';

  return (
    <div className="court-split">
      <section className="court-section" aria-labelledby="who-is-there">
        <SectionHead
          id="who-is-there"
          title="Wer ist dabei?"
          action={
            <span className="flex flex-wrap gap-2">
              <Button kind="line" onClick={handleSelectDefaults}>
                Stammspieler
              </Button>
              <Button kind="line" onClick={handleClearAll}>
                Leeren
              </Button>
            </span>
          }
        />
        <div className="court-pad grid gap-5 pb-6">
          <p>
            Tippe auf jeden, der spielen kann. Dabei sind{' '}
            {countText(
              men.length,
              isYouth ? 'Junge' : 'Herr',
              isYouth ? 'Jungen' : 'Herren',
            )}{' '}
            und{' '}
            {countText(
              women.length,
              isYouth ? 'Mädchen' : 'Dame',
              isYouth ? 'Mädchen' : 'Damen',
            )}
            . {describeMissing(men.length, women.length, isYouth)}
          </p>
          <PlayerPicks title={menLabel} players={visible(roster.men)} {...picks} />
          <PlayerPicks title={womenLabel} players={visible(roster.women)} {...picks} />
          {showLower && (
            <>
              <PlayerPicks
                title={`${menLabel} aus tieferen Mannschaften`}
                players={visible(lower.men)}
                {...picks}
              />
              <PlayerPicks
                title={`${womenLabel} aus tieferen Mannschaften`}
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
                  savePlan(selected, autoSortLineup(assignment));
                  setMessage('HD und HE automatisch nach BLV-NRW-Rangliste sortiert.');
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
              roster={roster}
              men={men}
              women={women}
              onChange={setSlot}
              onSwapHd={() => {
                savePlan(selected, swapHerrendoppel(assignment));
                setMessage('1. HD und 2. HD getauscht.');
              }}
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
              onClick={() => void handleCopyWhatsApp()}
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
