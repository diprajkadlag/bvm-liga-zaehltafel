import { useMemo, useState } from 'react';
import { useLeagueData } from '../../context/LeagueDataContext';
import { LinkButton } from '../../design/Button';
import { Board, MatchBoard } from '../../design/MatchBoard';
import { MatchFacts } from '../../design/MatchFacts';
import { MatchList, MatchRow } from '../../design/MatchRow';
import { SectionHead } from '../../design/SectionHead';
import { EmptyState } from '../../design/States';
import { TieTag } from '../../design/StatusTag';
import {
  countText,
  getBoardTitle,
  getCountdownText,
  getTieView,
  type TieView,
} from '../../design/tieView';
import { isCurrentOrAhead } from '../../domain/tieStatus';
import { sortTeamsCanonical, type Tie } from '../../types/domain';
import { TeamSelect } from './TeamSelect';

const LAST_RESULTS = 3;

/** The board for the next day with matches of the whole club */
function NextMatchdayBoard({ views, first }: { views: TieView[]; first: TieView }) {
  const { when } = first;
  const homeGames = views.filter((view) => view.bvm.side === 'home').length;
  return (
    <Board
      names={[<span key="a">Nächster</span>, <span key="b">Spieltag</span>]}
      cards={[{ value: when.day }, { value: when.month }]}
      label={`Nächster Spieltag: ${when.full}`}
      facts={
        <>
          <div>
            <p className="t-h3">{when.long}</p>
            <p className="t-quiet">Das erste Spiel beginnt um {when.time} Uhr</p>
          </div>
          <div>
            <p className="font-semibold">{countText(views.length, 'Spiel', 'Spiele')}</p>
            <p className="t-small t-quiet">
              {homeGames} zu Hause, {views.length - homeGames} auswärts
            </p>
          </div>
        </>
      }
    />
  );
}

/** Today without a match: the next match on the board, then the last results. */
export function MatchFreeDay({ nowMs }: { nowMs: number }) {
  const {
    ties,
    teams,
    teamsById,
    venuesById,
    myTeam,
    seasonId,
    withSeasonParam,
  } = useLeagueData();
  const [chosenTeamId, setChosenTeamId] = useState<string | null>(null);

  const orderedTeams = useMemo(() => sortTeamsCanonical(teams), [teams]);
  const teamId = chosenTeamId ?? myTeam?.id ?? 'all';
  const team = teamId === 'all' ? undefined : teamsById.get(teamId);

  const { ahead, results } = useMemo(() => {
    const toView = (tie: Tie) => getTieView(tie, teamsById.get(tie.teamId), nowMs);
    const own = teamId === 'all' ? ties : ties.filter((t) => t.teamId === teamId);
    const sorted = [...own].sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
    return {
      ahead: sorted.filter((t) => isCurrentOrAhead(t, nowMs)).map(toView),
      results: sorted
        .filter((t) => t.status === 'completed')
        .slice(-LAST_RESULTS)
        .reverse()
        .map(toView),
    };
  }, [ties, teamId, teamsById, nowMs]);

  const next = ahead[0];
  const nextDay = next ? ahead.filter((v) => v.when.key === next.when.key) : [];
  const matchLink = (view: TieView) => withSeasonParam(`/match/${view.tie.id}`);

  return (
    <div className="court court--lined court-split">
      <div>
        <header className="page-head">
          <div>
            <h1 className="t-h1">Heute ist spielfrei</h1>
            {next && !team && (
              <p>
                Der Verein spielt wieder{' '}
                {getCountdownText(next.tie.scheduledAt, nowMs)}.
              </p>
            )}
          </div>
          <TeamSelect teams={orderedTeams} value={teamId} onChange={setChosenTeamId} />
        </header>

        {next && team && (
          <section className="court-section" aria-label="Nächstes Spiel">
            <MatchBoard
              key={next.tie.id}
              view={next}
              head={<h2 className="font-semibold">{getBoardTitle(next, false)}</h2>}
              tag={<TieTag view={next} />}
              facts={
                <MatchFacts
                  view={next}
                  venue={venuesById.get(next.tie.venueId)}
                  nowMs={nowMs}
                  seasonId={seasonId}
                  to={matchLink(next)}
                />
              }
            />
          </section>
        )}

        {next && !team && (
          <section className="court-section" aria-label="Nächster Spieltag">
            <NextMatchdayBoard key={next.when.key} views={nextDay} first={next} />
          </section>
        )}

        {!next && (
          <section className="court-section">
            <EmptyState title="Kein Spiel mehr geplant">
              <p>Der neue Spielplan steht hier, sobald ihn der Verband veröffentlicht.</p>
            </EmptyState>
          </section>
        )}
      </div>

      {!team && nextDay.length > 0 && (
        <div className="court-side">
          <section className="court-section" aria-labelledby="next-day">
            <SectionHead id="next-day" title={`Spiele am ${next?.when.short}`} />
            <MatchList>
              {nextDay.map((view) => (
                <MatchRow key={view.tie.id} view={view} context="day" to={matchLink(view)} />
              ))}
            </MatchList>
          </section>
        </div>
      )}

      {/* With one team the results take the right column */}
      <div className={team ? 'court-side' : undefined}>
        <section className="court-section" aria-labelledby="last-results">
          <SectionHead id="last-results" title="Letzte Ergebnisse" />
          {results.length > 0 ? (
            <MatchList>
              {results.map((view) => (
                <MatchRow key={view.tie.id} view={view} context="team" to={matchLink(view)} />
              ))}
            </MatchList>
          ) : (
            <p className="court-pad t-quiet pb-5">Es gibt noch kein Ergebnis.</p>
          )}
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
          <LinkButton kind="line" to={withSeasonParam('/spielplan')}>
            Ganzer Spielplan
          </LinkButton>
        </div>
      </div>
    </div>
  );
}
