import { lazy, Suspense, useMemo, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DataErrorCard } from '../components/layout/DataErrorCard';
import { PlayerStatsBoard } from '../components/teams/PlayerStatsBoard';
import { RosterBoard } from '../components/teams/RosterBoard';
import { StandingsBoard } from '../components/teams/StandingsBoard';
import { TeamMatches } from '../components/teams/TeamMatches';
import { TeamOverview } from '../components/teams/TeamOverview';
import { TeamRail } from '../components/teams/TeamRail';
import { TeamWall } from '../components/teams/TeamWall';
import { useCaptainAuth } from '../context/CaptainAuthContext';
import { useLeagueData } from '../context/LeagueDataContext';
import { Button, LinkButton } from '../design/Button';
import { Chips, Tabs } from '../design/Choice';
import { IconFlag } from '../design/icons';
import { Notice } from '../design/Notice';
import { LoadingState } from '../design/States';
import { getTieView } from '../design/tieView';
import { useMediaQuery } from '../design/useMediaQuery';
import { useNow } from '../design/useNow';
import {
  sortTeamsCanonical,
  type CategoryFilter,
  type Team,
} from '../types/domain';

const LineupPlanner = lazy(() =>
  import('../components/teams/LineupPlanner').then((m) => ({ default: m.LineupPlanner })),
);

const TAB_IDS = [
  'overview',
  'spielplan',
  'tabelle',
  'bilanzen',
  'meldeliste',
  'planer',
] as const;

type TabId = (typeof TAB_IDS)[number];

const CATEGORIES: readonly { value: CategoryFilter; label: string }[] = [
  { value: 'all', label: 'Alle' },
  { value: 'senioren', label: 'Senioren' },
  { value: 'jugend', label: 'Jugend' },
];

const isTab = (value: string | null): value is TabId =>
  (TAB_IDS as readonly string[]).includes(value ?? '');

/**
 * Start page. Without a choice it shows all teams, afterwards the own team.
 * Address: `?team=bvm-7&tab=tabelle&cat=jugend`. `team=all` shows the club.
 */
export function TeamsPage() {
  const {
    loading,
    error,
    reload,
    clubConfig,
    isArchivedSeason,
    myTeam,
    setMyTeamId,
    teams,
    teamsById,
    ties,
    standingsByTeamId,
    rostersByTeamId,
    saveTie,
  } = useLeagueData();
  const { isUnlocked, openPinModal } = useCaptainAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const nowMs = useNow();
  const showFullMeldelisteTab = useMediaQuery('(min-width: 430px)');
  const tabs = useMemo(
    () =>
      [
        { value: 'overview', label: 'Übersicht' },
        { value: 'spielplan', label: 'Spiele' },
        { value: 'tabelle', label: 'Tabelle' },
        { value: 'bilanzen', label: 'Bilanzen' },
        {
          value: 'meldeliste',
          label: showFullMeldelisteTab ? 'Meldeliste' : 'Kader',
        },
        { value: 'planer', label: 'Planer' },
      ] as const,
    [showFullMeldelisteTab],
  );

  const nameMode = clubConfig?.privacy.playerNameMode ?? 'full';
  const hasYouth = clubConfig?.enableYouthCategory ?? false;
  const wantedCategory = searchParams.get('cat');
  const category: CategoryFilter = !hasYouth
    ? 'senioren'
    : wantedCategory === 'senioren' || wantedCategory === 'jugend'
      ? wantedCategory
      : 'all';
  const wantedTab = searchParams.get('tab');
  const tab: TabId = isTab(wantedTab) ? wantedTab : 'overview';
  const wantedTeamId = searchParams.get('team');

  const allTeams = useMemo(() => sortTeamsCanonical(teams), [teams]);
  const shownTeams = useMemo(
    () => allTeams.filter((t) => category === 'all' || t.category === category),
    [allTeams, category],
  );

  const team: Team | undefined = useMemo(() => {
    const isWholeClub =
      wantedTeamId === 'all' && (tab === 'overview' || tab === 'bilanzen');
    if (isWholeClub) return undefined;
    const wanted = shownTeams.find((t) => t.id === wantedTeamId);
    if (wanted) return wanted;
    const mine = shownTeams.find((t) => t.id === myTeam?.id);
    // The first visit begins with the choice, a link to a tab opens a team
    if (mine || tab === 'overview') return mine;
    return (
      shownTeams.find((t) => (standingsByTeamId.get(t.id)?.rows.length ?? 0) > 0) ??
      shownTeams[0]
    );
  }, [wantedTeamId, tab, shownTeams, myTeam, standingsByTeamId]);

  const views = useMemo(
    () =>
      team
        ? ties
            .filter((tie) => tie.teamId === team.id)
            .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))
            .map((tie) => getTieView(tie, team, nowMs))
        : [],
    [ties, team, nowMs],
  );

  const getLink = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(patch)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    return `/teams?${next.toString()}`;
  };
  const openTab = (next: string) => {
    const params = new URLSearchParams(searchParams);
    params.set('tab', next);
    if (team) params.set('team', team.id);
    setSearchParams(params, { replace: true });
  };

  if (loading) return <LoadingState />;
  if (error) return <DataErrorCard message={error} onRetry={() => void reload()} />;

  if (!team && tab !== 'bilanzen') return <TeamWall teams={shownTeams} />;

  const rail = (
    <TeamRail
      teams={shownTeams}
      currentId={team?.id ?? 'all'}
      getLink={(id) =>
        getLink({ team: id, ...(id === 'all' && tab !== 'bilanzen' ? { tab: null } : {}) })
      }
    />
  );

  if (!team) {
    return (
      <>
        {rail}
        <div className="court court--lined">
          <header className="page-head">
            <h1 className="t-h1">Bilanzen aller Spieler</h1>
            {hasYouth && (
              <Chips
                label="Altersklasse"
                options={CATEGORIES}
                value={category}
                onChange={(next) => {
                  const params = new URLSearchParams(searchParams);
                  params.set('cat', next);
                  setSearchParams(params, { replace: true });
                }}
              />
            )}
          </header>
          <div className="court-section court-pad py-5">
            <PlayerStatsBoard
              ties={ties.filter((t) => category === 'all' || t.category === category)}
              teamId="all"
              teamsById={teamsById}
              playerNameMode={nameMode}
            />
          </div>
        </div>
      </>
    );
  }

  const table = standingsByTeamId.get(team.id)?.rows ?? [];
  const own = table.find((row) => row.isBvm);
  const isMine = myTeam?.id === team.id;
  const getTabLink = (next: string) => getLink({ team: team.id, tab: next });

  const renderTab = (): ReactNode => {
    switch (tab) {
      case 'overview':
        return (
          <TeamOverview team={team} views={views} nowMs={nowMs} getTabLink={getTabLink} />
        );
      case 'spielplan':
        return <TeamMatches team={team} views={views} />;
      case 'tabelle':
        return (
          <div
            className={`court-section ${table.length > 0 ? 'court-pad pt-3 pb-5 lg:pt-5' : ''}`}
          >
            <StandingsBoard standings={standingsByTeamId.get(team.id)} team={team} />
          </div>
        );
      case 'bilanzen':
        return (
          <div className="court-section court-pad py-5">
            <PlayerStatsBoard
              ties={ties}
              teamId={team.id}
              teamsById={teamsById}
              playerNameMode={nameMode}
            />
          </div>
        );
      case 'meldeliste':
        return (
          <RosterBoard
            roster={rostersByTeamId.get(team.id)}
            team={team}
            ties={ties}
            playerNameMode={nameMode}
            plannerLink={getTabLink('planer')}
          />
        );
      case 'planer':
        // Mini teams play six games without the rules that the planner checks
        return team.scoringFormat === 'nrw-6-21' ? (
          <div className="court-section court-pad grid justify-items-start gap-5 py-5">
            <Notice title="Kein Planer für Mini-Mannschaften" className="max-w-2xl">
              <p>
                Mini-Mannschaften spielen 6 geschlechtsneutrale Disziplinen (
                <strong>1. D, 2. D, 1. E, 2. E, 3. E, 4. E</strong>). Dafür gibt
                es hier keinen Planer. Nutze die Meldeliste oder trage die
                Aufstellung direkt in der Begegnung ein.
              </p>
            </Notice>
            <div className="flex flex-wrap gap-3">
              <LinkButton to={getTabLink('meldeliste')} replace>
                Zur Meldeliste
              </LinkButton>
              <LinkButton kind="line" to={getTabLink('spielplan')} replace>
                Zu den Spielen
              </LinkButton>
            </div>
          </div>
        ) : (
          <Suspense fallback={<div className="min-h-dvh" />}>
            <LineupPlanner
              team={team}
              roster={rostersByTeamId.get(team.id)}
              allTeams={allTeams}
              rostersByTeamId={rostersByTeamId}
              teamTies={views.map((view) => view.tie)}
              isArchivedSeason={isArchivedSeason}
              isCaptainUnlocked={isUnlocked}
              onUnlockCaptain={openPinModal}
              onApplyToTie={async (tie) => {
                await saveTie(tie);
              }}
            />
          </Suspense>
        );
    }
  };

  return (
    <>
      {rail}
      <div className="court court--lined">
        <header className="page-head page-head--team">
          <h1 className="t-h1">{team.shortName}</h1>
          <p>
            {team.division}
            {own && own.played > 0 && `, Platz ${own.rank} von ${table.length}`}
          </p>
          <Button
            kind={isMine ? 'card' : 'line'}
            icon={<IconFlag filled={isMine} />}
            aria-pressed={isMine}
            onClick={() => {
              // Without "my team" the address must keep the team on the screen
              if (wantedTeamId !== team.id) {
                setSearchParams(
                  (prev) => {
                    const params = new URLSearchParams(prev);
                    params.set('team', team.id);
                    return params;
                  },
                  { replace: true },
                );
              }
              setMyTeamId(isMine ? null : team.id);
            }}
          >
            Mein Team
          </Button>
          <Tabs
            label={`Ansichten von ${team.shortName}`}
            options={tabs}
            value={tab}
            onChange={openTab}
            fit
          />
        </header>
        {renderTab()}
      </div>
    </>
  );
}
