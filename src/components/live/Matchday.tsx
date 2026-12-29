import { useMemo } from 'react';
import { useLeagueData } from '../../context/LeagueDataContext';
import { LinkButton } from '../../design/Button';
import { DisciplineList } from '../../design/DisciplineRow';
import { MatchBoard } from '../../design/MatchBoard';
import { MatchFacts } from '../../design/MatchFacts';
import { MatchList, MatchRow } from '../../design/MatchRow';
import { SectionHead } from '../../design/SectionHead';
import { TieTag } from '../../design/StatusTag';
import { getDateParts, getTieView, type TieView } from '../../design/tieView';
import { evaluateDiscipline } from '../../domain/scoring';
import type { DisciplineMatch, Tie } from '../../types/domain';
import { describeMatchday, groupMatches, pickLeadMatch } from './dayGroups';

const isRunning = (match: DisciplineMatch) =>
  evaluateDiscipline(match).isLive ||
  (match.outcome === 'live' && match.sets.length > 0);

const hasPlayers = (match: DisciplineMatch) =>
  [...match.homePlayers, ...match.awayPlayers].some((name) => name.trim() !== '');

/** The games of the match on the board: first the running ones, then the rest */
function LeadGames({ view }: { view: TieView }) {
  const { clubConfig } = useLeagueData();
  const nameMode = clubConfig?.privacy.playerNameMode ?? 'full';
  const running = view.tie.disciplines.filter(isRunning);
  const others = view.tie.disciplines.filter(
    (match) => !isRunning(match) && hasPlayers(match),
  );

  return (
    <>
      {running.length > 0 && (
        <section className="court-section" aria-labelledby="on-court">
          <SectionHead id="on-court" title="Auf dem Feld" />
          <DisciplineList matches={running} playerNameMode={nameMode} />
        </section>
      )}
      {others.length > 0 && (
        <section className="court-section max-lg:hidden" aria-labelledby="lead-games">
          <SectionHead
            id="lead-games"
            title={view.state === 'live' ? 'Die anderen Spiele' : 'So haben sie gespielt'}
          />
          <DisciplineList matches={others} playerNameMode={nameMode} />
        </section>
      )}
    </>
  );
}

/** A day with matches: one match on the big board, the others in the list. */
export function Matchday({
  dayKey,
  ties,
  isToday,
  todayLink,
  nowMs,
}: {
  dayKey: string;
  ties: Tie[];
  isToday: boolean;
  todayLink: string;
  nowMs: number;
}) {
  const { teamsById, venuesById, myTeamId, seasonId, withSeasonParam } =
    useLeagueData();

  const views = useMemo(
    () => ties.map((tie) => getTieView(tie, teamsById.get(tie.teamId), nowMs)),
    [ties, teamsById, nowMs],
  );
  const lead = pickLeadMatch(views, myTeamId);
  const groups = groupMatches(views.filter((view) => view !== lead));
  const date = getDateParts(dayKey);

  if (!lead) return null;

  const liveCount = views.filter((view) => view.state === 'live').length;
  const openTodayCount = ties.filter((t) => t.status !== 'completed').length;
  const finishedTodayCount = ties.length - openTodayCount;

  const heading = isToday
    ? liveCount > 0
      ? 'Live-Spieltag'
      : openTodayCount > 0
        ? 'Heutiger Spieltag'
        : 'Ergebnisse von heute'
    : date.long;

  const subtitle = isToday
    ? liveCount > 0
      ? [
          `${liveCount} aktive ${liveCount === 1 ? 'Begegnung' : 'Begegnungen'} heute`,
          openTodayCount > liveCount && `${openTodayCount - liveCount} weitere`,
          finishedTodayCount > 0 && `${finishedTodayCount} beendet`,
        ]
          .filter(Boolean)
          .join(' · ')
      : openTodayCount > 0
        ? [
            `${openTodayCount} ${openTodayCount === 1 ? 'Begegnung' : 'Begegnungen'} heute`,
            finishedTodayCount > 0 && `${finishedTodayCount} beendet`,
          ]
            .filter(Boolean)
            .join(' · ')
        : `${finishedTodayCount} ${finishedTodayCount === 1 ? 'Begegnung' : 'Begegnungen'} beendet`
    : describeMatchday(views);

  return (
    <div className="court court--lined court-split">
      <div>
        <header className="page-head">
          <div>
            <h1 className="t-h1">{heading}</h1>
            <p>{subtitle}</p>
          </div>
          {!isToday && (
            <LinkButton kind="line" to={todayLink} replace>
              Zu heute
            </LinkButton>
          )}
        </header>
        <section className="court-section" aria-label="Spiel auf der Tafel">
          <MatchBoard
            key={lead.tie.id}
            view={lead}
            showTime
            head={
              <span className="font-semibold">
                {lead.team?.division}, {lead.tie.matchday}. Spieltag
              </span>
            }
            tag={<TieTag view={lead} />}
            facts={
              <MatchFacts
                view={lead}
                venue={venuesById.get(lead.tie.venueId)}
                nowMs={nowMs}
                seasonId={seasonId}
                to={withSeasonParam(`/match/${lead.tie.id}`)}
                showDate={false}
              />
            }
          />
        </section>
        <LeadGames view={lead} />
      </div>

      <div className="court-side">
        {groups.map((group) => (
          <section
            key={group.title}
            className="court-section"
            aria-label={group.title}
          >
            <SectionHead title={group.title} />
            <MatchList>
              {group.views.map((view) => (
                <MatchRow
                  key={view.tie.id}
                  view={view}
                  context="day"
                  to={withSeasonParam(`/match/${view.tie.id}`)}
                />
              ))}
            </MatchList>
          </section>
        ))}
        <div className="court-section court-pad py-5">
          <LinkButton kind="line" to={withSeasonParam('/spielplan')}>
            Ganzer Spielplan
          </LinkButton>
        </div>
      </div>
    </div>
  );
}
