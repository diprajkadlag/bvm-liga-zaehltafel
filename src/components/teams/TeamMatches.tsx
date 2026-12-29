import { useMemo, useState } from 'react';
import { useLeagueData } from '../../context/LeagueDataContext';
import { Button, ExternalButton } from '../../design/Button';
import { IconCalendarAdd, IconExternal } from '../../design/icons';
import { MatchList, MatchRow } from '../../design/MatchRow';
import { SectionHead } from '../../design/SectionHead';
import { EmptyState } from '../../design/States';
import type { TieView } from '../../design/tieView';
import type { Team } from '../../types/domain';
import { buildScheduleIcs, downloadIcsFile } from '../../utils/icsExport';

/** All matches of a team: what is still to come, and what is over. */
export function TeamMatches({ team, views }: { team: Team; views: TieView[] }) {
  const { teamsById, venuesById, seasonId, currentSeason, withSeasonParam } =
    useLeagueData();
  const [notice, setNotice] = useState<string | null>(null);

  const { ahead, over } = useMemo(() => {
    const isAhead = (view: TieView) =>
      view.state === 'live' || view.state === 'soon' || view.state === 'postponed';
    return {
      ahead: views.filter(isAhead),
      over: views.filter((view) => !isAhead(view)).reverse(),
    };
  }, [views]);

  const saveCalendar = () => {
    const file = `bvm-liga-${seasonId}-${team.id}.ics`;
    downloadIcsFile(
      file,
      buildScheduleIcs({
        ties: views.map((view) => view.tie),
        teamsById,
        venuesById,
        seasonId,
        calendarName: `BVM Liga — ${team.name} (${currentSeason.shortLabel})`,
      }),
    );
    setNotice(`Die Datei ${file} mit ${views.length} Terminen ist gespeichert.`);
    window.setTimeout(() => setNotice(null), 4000);
  };

  if (views.length === 0) {
    return (
      <div className="court-section">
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
      </div>
    );
  }

  const renderList = (list: TieView[]) => (
    <MatchList>
      {list.map((view) => (
        <MatchRow
          key={view.tie.id}
          view={view}
          context="team"
          to={withSeasonParam(`/match/${view.tie.id}`)}
        />
      ))}
    </MatchList>
  );

  return (
    <div className="court-split" data-equal="">
      <div>
        <section className="court-section" aria-labelledby="matches-ahead">
          <SectionHead
            id="matches-ahead"
            title="Kommt noch"
            action={
              <Button kind="line" icon={<IconCalendarAdd />} onClick={saveCalendar}>
                In den Kalender
              </Button>
            }
          />
          <p role="status" className={notice ? 'court-pad t-small pb-3' : 'visually-hidden'}>
            {notice}
          </p>
          {ahead.length > 0 ? (
            renderList(ahead)
          ) : (
            <p className="court-pad t-quiet pb-5">
              In dieser Saison ist kein Spiel mehr geplant.
            </p>
          )}
        </section>
      </div>
      <div className="court-side">
        <section className="court-section" aria-labelledby="matches-over">
          <SectionHead id="matches-over" title="Bisher" />
          {over.length > 0 ? (
            renderList(over)
          ) : (
            <p className="court-pad t-quiet pb-5">Die Saison beginnt erst.</p>
          )}
        </section>
      </div>
    </div>
  );
}
