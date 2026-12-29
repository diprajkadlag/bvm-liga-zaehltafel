import { useMemo, useState } from 'react';
import { useLeagueData } from '../../context/LeagueDataContext';
import { LinkButton } from '../../design/Button';
import { MatchBoard } from '../../design/MatchBoard';
import { MatchFacts } from '../../design/MatchFacts';
import { MatchList, MatchRow } from '../../design/MatchRow';
import { SectionHead } from '../../design/SectionHead';
import { EmptyState } from '../../design/States';
import { TieTag } from '../../design/StatusTag';
import { countText, getRecordText, getTieView, type TieView } from '../../design/tieView';
import { computeTeamRecord } from '../../domain/aggregation';
import { sortTeamsCanonical } from '../../types/domain';
import { ClubTable } from '../teams/ClubTable';
import { TeamSelect } from './TeamSelect';

const LAST_RESULTS = 4;

/** An archive season on the page "Live": the last match and the final places. */
export function SeasonReview() {
  const {
    ties,
    teams,
    teamsById,
    venuesById,
    myTeam,
    seasonId,
    currentSeason,
    withSeasonParam,
  } = useLeagueData();
  const [chosenTeamId, setChosenTeamId] = useState<string | null>(null);

  const orderedTeams = useMemo(() => sortTeamsCanonical(teams), [teams]);
  const wantedId = chosenTeamId ?? myTeam?.id ?? 'all';
  const team = wantedId === 'all' ? undefined : teamsById.get(wantedId);

  const results = useMemo(
    () =>
      ties
        .filter((t) => t.status === 'completed' && (!team || t.teamId === team.id))
        .sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt))
        .slice(0, LAST_RESULTS)
        .map((tie) => getTieView(tie, teamsById.get(tie.teamId))),
    [ties, team, teamsById],
  );

  const record = useMemo(
    () =>
      (team ? [team] : orderedTeams).reduce(
        (sum, t) => {
          const r = computeTeamRecord(t.id, ties);
          return {
            played: sum.played + r.played,
            wins: sum.wins + r.wins,
            draws: sum.draws + r.draws,
            losses: sum.losses + r.losses,
            points: `${sum.pointsFor + r.leaguePointsFor}:${sum.pointsAgainst + r.leaguePointsAgainst}`,
            pointsFor: sum.pointsFor + r.leaguePointsFor,
            pointsAgainst: sum.pointsAgainst + r.leaguePointsAgainst,
            games: `${sum.gamesFor + r.matchesFor}:${sum.gamesAgainst + r.matchesAgainst}`,
            gamesFor: sum.gamesFor + r.matchesFor,
            gamesAgainst: sum.gamesAgainst + r.matchesAgainst,
          };
        },
        {
          played: 0, wins: 0, draws: 0, losses: 0,
          points: '0:0', pointsFor: 0, pointsAgainst: 0,
          games: '0:0', gamesFor: 0, gamesAgainst: 0,
        },
      ),
    [team, orderedTeams, ties],
  );

  const [last, ...earlier] = results;
  const matchLink = (view: TieView) => withSeasonParam(`/match/${view.tie.id}`);

  return (
    <div className="court court--lined court-split">
      <div>
        <header className="page-head">
          <div>
            <h1 className="t-h1">Rückblick {currentSeason.shortLabel}</h1>
            <p>
              {record.played > 0
                ? `${countText(record.played, 'Spiel', 'Spiele')}: ${getRecordText(record.wins, record.draws, record.losses)}.`
                : 'Aus dieser Saison ist kein Ergebnis gespeichert.'}
            </p>
          </div>
          <TeamSelect
            teams={orderedTeams}
            value={team?.id ?? 'all'}
            onChange={setChosenTeamId}
          />
        </header>

        <section className="court-section" aria-label="Letztes Spiel der Saison">
          {last ? (
            <MatchBoard
              key={last.tie.id}
              view={last}
              head={
                <span className="font-semibold">
                  Letztes Spiel, {last.team?.division}
                </span>
              }
              tag={<TieTag view={last} />}
              facts={
                <MatchFacts
                  view={last}
                  venue={venuesById.get(last.tie.venueId)}
                  nowMs={0}
                  seasonId={seasonId}
                  to={matchLink(last)}
                />
              }
            />
          ) : (
            <EmptyState title="Kein Ergebnis gespeichert">
              <p>Wähle eine andere Mannschaft oder eine andere Saison.</p>
            </EmptyState>
          )}
        </section>

        {earlier.length > 0 && (
          <section className="court-section" aria-labelledby="earlier">
            <SectionHead id="earlier" title="Die Spiele davor" />
            <MatchList>
              {earlier.map((view) => (
                <MatchRow key={view.tie.id} view={view} context="team" to={matchLink(view)} />
              ))}
            </MatchList>
          </section>
        )}
      </div>

      <div className="court-side">
        <section className="court-section" aria-labelledby="final-places">
          <SectionHead id="final-places" title="So stand es am Ende" />
          <div className="court-pad pb-5">
            <ClubTable teams={team ? [team] : orderedTeams} />
            <p className="t-small t-quiet mt-3">
              Tabellenpunkte {record.points}, gewonnene und verlorene Spiele{' '}
              {record.games}.
            </p>
          </div>
        </section>
        <div className="court-section court-pad flex flex-wrap gap-3 py-5">
          <LinkButton
            kind="line"
            to={withSeasonParam(
              team
                ? `/spielplan?team=${team.id}&status=completed`
                : '/spielplan?cat=all&team=all&status=completed',
            )}
          >
            Alle Ergebnisse
          </LinkButton>
        </div>
      </div>
    </div>
  );
}
