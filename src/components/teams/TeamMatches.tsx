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
  const {
    teamsById,
    venuesById,
    seasonId,
    currentSeason,
    isArchivedSeason,
    withSeasonParam,
  } = useLeagueData();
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

  const calendarAction = (
    <Button kind="line" icon={<IconCalendarAdd />} onClick={saveCalendar}>
      In den Kalender
    </Button>
  );

  // When only one half has matches (e.g. archive season), avoid an empty desktop column
  if (ahead.length === 0 || over.length === 0) {
    const list = ahead.length > 0 ? ahead : over;
    const title =
      ahead.length > 0
        ? 'Kommt noch'
        : isArchivedSeason
          ? 'Spiele der Saison'
          : 'Bisher';
    return (
      <section className="court-section" aria-labelledby="matches-all">
        <SectionHead id="matches-all" title={title} action={calendarAction} />
        <p role="status" className={notice ? 'court-pad t-small pb-3' : 'visually-hidden'}>
          {notice}
        </p>
        {!isArchivedSeason && ahead.length === 0 && (
          <p className="court-pad t-quiet -mt-1 pb-3">
            In dieser Saison ist kein Spiel mehr geplant.
          </p>
        )}
        {renderList(list)}
      </section>
    );
  }

  return (
    <div className="court-split" data-equal="">
      <div>
        <section className="court-section" aria-labelledby="matches-ahead">
          <SectionHead
            id="matches-ahead"
            title="Kommt noch"
            action={calendarAction}
          />
          <p role="status" className={notice ? 'court-pad t-small pb-3' : 'visually-hidden'}>
            {notice}
          </p>
          {renderList(ahead)}
        </section>
      </div>
      <div className="court-side">
        <section className="court-section" aria-labelledby="matches-over">
          <SectionHead id="matches-over" title="Bisher" />
          {renderList(over)}
        </section>
      </div>
    </div>
  );
}
