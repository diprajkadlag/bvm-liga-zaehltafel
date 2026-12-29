import { Fragment, useMemo } from 'react';
import { useLeagueData } from '../../context/LeagueDataContext';
import { ExternalButton, LinkButton } from '../../design/Button';
import { IconExternal } from '../../design/icons';
import { SectionHead } from '../../design/SectionHead';
import { SlotBoard, SlotZone } from '../../design/SlotBoard';
import { TeamMark } from '../../design/TeamMark';
import { computeTeamRecord } from '../../domain/aggregation';
import { getTeamStandingRank } from '../../domain/standings';
import {
  sortTeamsCanonical,
  type Team,
  type TeamStandings,
  type Tie,
} from '../../types/domain';
import { TeamClubCrest } from '../brand/TeamClubCrest';

const ZONE_WORDS = {
  promotion: 'Aufstieg',
  relegation: 'Abstieg',
  none: '',
} as const;

interface ScheduleStandingsSidebarProps {
  teams: Team[];
  ties: Tie[];
  standings: TeamStandings[];
  standingsByTeamId: Map<string, TeamStandings>;
  selectedTeam: string;
  onSelectTeam: (teamId: string) => void;
}

/**
 * Small table beside the schedule on desktop and below it on phones.
 * Shows the league table when one team is chosen, or all teams to pick from.
 */
export function ScheduleStandingsSidebar({
  teams,
  ties,
  standings,
  standingsByTeamId,
  selectedTeam,
  onSelectTeam,
}: ScheduleStandingsSidebarProps) {
  const { withSeasonParam } = useLeagueData();

  const orderedTeams = useMemo(() => sortTeamsCanonical(teams), [teams]);
  const selectedTeamMeta =
    selectedTeam === 'all'
      ? undefined
      : orderedTeams.find((t) => t.id === selectedTeam);
  const selectedStandings =
    selectedTeam === 'all' ? undefined : standingsByTeamId.get(selectedTeam);

  const sortedRows = useMemo(
    () => selectedStandings?.rows ?? [],
    [selectedStandings?.rows],
  );

  if (selectedTeamMeta) {
    const externalUrl = selectedStandings?.sourceUrl || selectedTeamMeta.externalUrl;

    return (
      <aside
        aria-labelledby="sp-standings-head"
        className="court-section sp-side-sticky"
      >
        <SectionHead
          id="sp-standings-head"
          title="Tabelle"
          action={
            sortedRows.length > 0 ? (
              <LinkButton
                kind="line"
                to={withSeasonParam(`/teams?team=${selectedTeamMeta.id}&tab=tabelle`)}
              >
                Alle Zahlen
              </LinkButton>
            ) : undefined
          }
        />
        <p className="court-pad t-small t-quiet -mt-1 pb-3">
          {selectedStandings?.division ?? selectedTeamMeta.division}
        </p>

        {sortedRows.length > 0 ? (
          <div className="court-pad pb-5">
            <SlotBoard caption={`Tabelle ${selectedStandings?.division ?? selectedTeamMeta.division}`}>
              <thead>
                <tr>
                  <th scope="col" className="slot-board__place">
                    <span className="visually-hidden">Platz</span>
                  </th>
                  <th scope="col" className="slot-board__name">
                    Mannschaft
                  </th>
                  <th scope="col">
                    <abbr title="Ausgetragene Spiele" className="no-underline">
                      Sp.
                    </abbr>
                  </th>
                  <th scope="col">Punkte</th>
                </tr>
              </thead>
              <tbody>
                {sortedRows.map((row, idx) => {
                  const before = idx === 0 ? 'none' : (sortedRows[idx - 1]?.zone ?? 'none');
                  return (
                    <Fragment key={row.teamName}>
                      {row.zone !== before && (
                        <SlotZone columns={4}>{ZONE_WORDS[row.zone]}</SlotZone>
                      )}
                      <tr data-bvm={row.isBvm || undefined}>
                        <td className="slot-board__place">{row.rank}</td>
                        <th scope="row" className="slot-board__name">
                          <span className="flex items-center gap-2.5">
                            <TeamClubCrest teamName={row.teamName} size="xs" />
                            <span className="sp-team-wrap min-w-0" lang="de">
                              {row.teamName}
                            </span>
                          </span>
                        </th>
                        <td className="slot-board__quiet">{row.played}</td>
                        <td className="slot-board__main">
                          {row.leaguePointsFor}:{row.leaguePointsAgainst}
                        </td>
                      </tr>
                    </Fragment>
                  );
                })}
              </tbody>
            </SlotBoard>
          </div>
        ) : (
          <div className="court-pad grid justify-items-start gap-3 pb-5">
            <p className="t-quiet">
              Der Verband zeigt die Tabelle der {selectedTeamMeta.division} nur auf
              seiner eigenen Seite.
            </p>
            {externalUrl && (
              <ExternalButton href={externalUrl} icon={<IconExternal />}>
                Tabelle beim DBV
              </ExternalButton>
            )}
          </div>
        )}
      </aside>
    );
  }

  return (
    <aside
      aria-labelledby="sp-teams-head"
      className="court-section sp-side-sticky"
    >
      <SectionHead
        id="sp-teams-head"
        title="Mannschaften"
        action={
          <LinkButton kind="line" to={withSeasonParam('/teams?tab=tabelle')}>
            Alle Tabellen
          </LinkButton>
        }
      />
      <div className="court-pad pb-5">
        <SlotBoard caption="Alle Mannschaften mit Liga, Platz und Punkten">
          <thead>
            <tr>
              <th scope="col" className="slot-board__place">
                <span className="visually-hidden">Mannschaft</span>
              </th>
              <th scope="col" className="slot-board__name">
                Liga
              </th>
              <th scope="col">Platz</th>
              <th scope="col">Punkte</th>
            </tr>
          </thead>
          <tbody>
            {orderedTeams.map((team, idx) => {
              const prev = orderedTeams[idx - 1];
              const showYouthDivider =
                prev !== undefined && prev.category !== team.category;
              const rec = computeTeamRecord(team.id, ties);
              const rank = getTeamStandingRank(standings, team.id);
              const teamStanding = standingsByTeamId.get(team.id);
              const isExternal =
                (!teamStanding || teamStanding.rows.length === 0) &&
                Boolean(team.externalUrl) &&
                rec.played === 0;

              return (
                <Fragment key={team.id}>
                  {showYouthDivider && <SlotZone columns={4}>Jugend</SlotZone>}
                  <tr>
                    <td className="slot-board__place">
                      <TeamMark team={team} />
                    </td>
                    <th scope="row" className="slot-board__name">
                      <button
                        type="button"
                        className="sp-sidebar-team-btn"
                        onClick={() => onSelectTeam(team.id)}
                      >
                        <span className="visually-hidden">
                          {team.shortName} filtern,{' '}
                        </span>
                        <span>{team.division}</span>
                      </button>
                    </th>
                    <td className="slot-board__main">
                      {rank ? `${rank}.` : '–'}
                    </td>
                    <td className={isExternal ? 'slot-board__quiet' : undefined}>
                      {isExternal
                        ? 'DBV'
                        : rec.played > 0
                          ? `${rec.leaguePointsFor}:${rec.leaguePointsAgainst}`
                          : '–'}
                    </td>
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </SlotBoard>
      </div>
    </aside>
  );
}
