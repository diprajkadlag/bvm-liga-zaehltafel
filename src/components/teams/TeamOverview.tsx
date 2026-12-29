import { useLeagueData } from '../../context/LeagueDataContext';
import { ExternalButton, LinkButton } from '../../design/Button';
import { DisciplineList } from '../../design/DisciplineRow';
import { IconExternal } from '../../design/icons';
import { MatchBoard } from '../../design/MatchBoard';
import { MatchFacts } from '../../design/MatchFacts';
import { MatchList, MatchRow } from '../../design/MatchRow';
import { SectionHead } from '../../design/SectionHead';
import { EmptyState } from '../../design/States';
import { TieTag } from '../../design/StatusTag';
import { getBoardTitle, getRecordText, type TieView } from '../../design/tieView';
import { useMediaQuery } from '../../design/useMediaQuery';
import { computeTeamRecord } from '../../domain/aggregation';
import { evaluateDiscipline } from '../../domain/scoring';
import { isCurrentOrAhead } from '../../domain/tieStatus';
import type { Team } from '../../types/domain';
import { useTodayKey } from '../live/useTodayKey';
import { StandingsBoard } from './StandingsBoard';

const LAST_RESULTS = 3;

/** Why there is no match on the board */
function NoMatch({ team, views }: { team: Team; views: TieView[] }) {
  if (views.length === 0) {
    return (
      <EmptyState
        title={`Keine Spiele von ${team.shortName} gespeichert`}
        action={
          team.externalUrl && (
            <ExternalButton href={team.externalUrl} icon={<IconExternal />}>
              Offizielle DBV-Seite
            </ExternalButton>
          )
        }
      >
        <p>Der Verband zeigt die Spiele der {team.division} nur auf seiner Seite.</p>
      </EmptyState>
    );
  }
  const allCancelled = views.every((view) => view.state === 'cancelled');
  return (
    <EmptyState
      title={
        allCancelled
          ? `${team.shortName} spielt in dieser Saison nicht`
          : 'Kein Spiel mehr geplant'
      }
    >
      <p>
        {allCancelled
          ? `Alle ${views.length} Spiele sind abgesagt.`
          : 'Die letzten Ergebnisse stehen in der Liste.'}
      </p>
    </EmptyState>
  );
}

/**
 * The page of a team in the order of the questions: next match, last results,
 * place in the table, who played which game.
 */
export function TeamOverview({
  team,
  views,
  nowMs,
  getTabLink,
}: {
  team: Team;
  /** All matches of the team, the oldest first */
  views: TieView[];
  nowMs: number;
  getTabLink: (tab: string) => string;
}) {
  const {
    clubConfig,
    ties,
    venuesById,
    seasonId,
    standingsByTeamId,
    isArchivedSeason,
    withSeasonParam,
  } = useLeagueData();
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const todayKey = useTodayKey();
  const nameMode = clubConfig?.privacy.playerNameMode ?? 'full';
  const standings = standingsByTeamId.get(team.id);
  const matchLink = (view: TieView) => withSeasonParam(`/match/${view.tie.id}`);

  const played = views.filter((view) => view.state === 'played').reverse();
  // A match that began today stays on the board, also without an entry
  const next = isArchivedSeason
    ? undefined
    : (views.find((view) => view.state === 'live') ??
      views.find((view) => view.state === 'waiting') ??
      views.find((view) => isCurrentOrAhead(view.tie, nowMs)));
  const board = next ?? (isArchivedSeason ? played[0] : undefined);
  const results = played.filter((view) => view !== board).slice(0, LAST_RESULTS);
  const isToday = board?.when.key === todayKey;

  const running =
    board?.state === 'live'
      ? board.tie.disciplines.filter((match) => evaluateDiscipline(match).isLive)
      : [];
  const lastWithNames = played.find((view) =>
    view.tie.disciplines.some((match) =>
      [...match.homePlayers, ...match.awayPlayers].some((name) => name.trim() !== ''),
    ),
  );
  const record = computeTeamRecord(team.id, ties);

  // The two first teams play in leagues that have their own portal
  if (views.length === 0 && (standings?.rows.length ?? 0) === 0) {
    return (
      <div className="court-section">
        <EmptyState
          title="Spiele und Tabelle stehen beim DBV"
          action={
            team.externalUrl && (
              <ExternalButton href={team.externalUrl} icon={<IconExternal />}>
                Offizielle DBV-Seite
              </ExternalButton>
            )
          }
        >
          <p>
            Der Verband zeigt die {team.division} nur auf seiner eigenen Seite. Hier ist
            von {team.shortName} nichts gespeichert.
          </p>
        </EmptyState>
      </div>
    );
  }

  const resultsSection = results.length > 0 && (
    <section className="court-section" aria-labelledby="last-results">
      <SectionHead
        id="last-results"
        title={isArchivedSeason ? 'Die Spiele davor' : 'Letzte Ergebnisse'}
        action={
          <LinkButton kind="line" to={getTabLink('spielplan')} replace>
            Alle Spiele
          </LinkButton>
        }
      />
      <MatchList>
        {results.map((view) => (
          <MatchRow key={view.tie.id} view={view} context="team" to={matchLink(view)} />
        ))}
      </MatchList>
    </section>
  );

  return (
    <div className="court-split">
      <div>
        <section className="court-section" aria-label="Spiel auf der Tafel">
          {board ? (
            <MatchBoard
              key={board.tie.id}
              view={board}
              showTime={isToday}
              head={
                <h2 className="font-semibold">
                  {isArchivedSeason
                    ? 'Letztes Spiel der Saison'
                    : getBoardTitle(board, isToday)}
                </h2>
              }
              tag={<TieTag view={board} />}
              facts={
                <MatchFacts
                  view={board}
                  venue={venuesById.get(board.tie.venueId)}
                  nowMs={nowMs}
                  seasonId={seasonId}
                  to={matchLink(board)}
                />
              }
            />
          ) : (
            <NoMatch team={team} views={views} />
          )}
        </section>

        {running.length > 0 && (
          <section className="court-section" aria-labelledby="on-court">
            <SectionHead id="on-court" title="Auf dem Feld" />
            <DisciplineList matches={running} playerNameMode={nameMode} />
          </section>
        )}

        {!isDesktop && resultsSection}
      </div>

      <div className="court-side">
        <section className="court-section" aria-labelledby="team-table">
          <SectionHead
            id="team-table"
            title="Tabelle"
            action={
              standings &&
              standings.rows.length > 0 && (
                <LinkButton kind="line" to={getTabLink('tabelle')} replace>
                  Alle Zahlen
                </LinkButton>
              )
            }
          />
          {standings && standings.rows.length > 0 ? (
            <div className="court-pad pb-5">
              <StandingsBoard standings={standings} team={team} compact />
              {record.played > 0 && (
                <p className="mt-3">
                  {isArchivedSeason ? 'Am Ende' : 'Bisher'}{' '}
                  {getRecordText(record.wins, record.draws, record.losses)}.
                </p>
              )}
            </div>
          ) : (
            <StandingsBoard standings={standings} team={team} compact />
          )}
        </section>

        {isDesktop && resultsSection}
      </div>

      {lastWithNames && (
        <section className="court-section" aria-labelledby="last-lineup">
          <SectionHead
            id="last-lineup"
            title="Zuletzt so gespielt"
            action={
              <LinkButton kind="line" to={matchLink(lastWithNames)}>
                Spielbericht
              </LinkButton>
            }
          />
          <p className="court-pad t-quiet -mt-1 pb-3 text-balance">
            {lastWithNames.when.long}, {lastWithNames.home.label} gegen{' '}
            {lastWithNames.guest.label}
          </p>
          <DisciplineList
            matches={lastWithNames.tie.disciplines}
            playerNameMode={nameMode}
          />
        </section>
      )}
    </div>
  );
}
