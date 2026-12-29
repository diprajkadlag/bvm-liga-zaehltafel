import { useEffect, useMemo } from 'react';
import { MatchList } from '../../design/MatchRow';
import { SectionHead } from '../../design/SectionHead';
import { countText } from '../../design/tieView';
import type { Team, Tie, Venue } from '../../types/domain';
import { groupTiesByDay, groupTiesByMonth } from './scheduleState';
import { TieListCard } from './TieListCard';
import { TieMatchCard } from './TieMatchCard';
import { useGrowingCount } from './useGrowingCount';

interface ScheduleListProps {
  ties: Tie[];
  listKey: string;
  teamsById: Map<string, Team>;
  venuesById: Map<string, Venue>;
  nowMs: number;
}

/**
 * View "Karten": draws the first screen of matches right away and grows by 12
 * matches per step until all matches are in the DOM (for Ctrl+F and printing).
 */
export function ScheduleKartenList({
  ties,
  listKey,
  teamsById,
  venuesById,
  nowMs,
  myTeamId,
  wantedDayKey,
}: ScheduleListProps & {
  myTeamId: string | null;
  wantedDayKey: string | null;
}) {
  // Measured card height in Zähltafel Karten view (~208 px per match)
  const count = useGrowingCount(ties.length, listKey, 208);

  const dayGroups = useMemo(
    () => groupTiesByDay(ties.slice(0, count), myTeamId),
    [ties, count, myTeamId],
  );

  // When a visitor picks a match day in the HangRail, scroll it into view once drawn
  const hasWantedDay =
    wantedDayKey !== null && dayGroups.some((d) => d.dateKey === wantedDayKey);
  useEffect(() => {
    if (!wantedDayKey || !hasWantedDay) return;
    document
      .getElementById(`day-${wantedDayKey}`)
      ?.scrollIntoView({ behavior: 'auto', block: 'start' });
  }, [wantedDayKey, hasWantedDay]);

  return (
    <>
      {dayGroups.map((day) => (
        <section
          key={day.dateKey}
          className="court-section"
          aria-labelledby={`day-${day.dateKey}`}
        >
          <SectionHead
            id={`day-${day.dateKey}`}
            title={day.date.long}
            action={
              <span className="t-quiet t-num">
                {countText(day.ties.length, 'Spiel', 'Spiele')}
              </span>
            }
          />
          <div className="sp-day-list">
            {day.ties.map((tie) => (
              <TieMatchCard
                key={tie.id}
                tie={tie}
                team={teamsById.get(tie.teamId)}
                venue={venuesById.get(tie.venueId)}
                nowMs={nowMs}
                showTime
              />
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

/**
 * View "Liste": draws the first screen of rows right away and grows by 12
 * matches per step until all 164 matches are in the DOM.
 */
export function ScheduleListeRows({
  ties,
  listKey,
  teamsById,
  venuesById,
  nowMs,
}: ScheduleListProps) {
  // Measured row height in Zähltafel Liste view (~82 px per match)
  const count = useGrowingCount(ties.length, listKey, 82);

  const monthGroups = useMemo(
    () => groupTiesByMonth(ties.slice(0, count)),
    [ties, count],
  );

  return (
    <>
      {monthGroups.map((month) => (
        <section
          key={month.key}
          className="court-section"
          aria-labelledby={`month-${month.key}`}
        >
          <SectionHead
            id={`month-${month.key}`}
            title={month.label}
            action={
              <span className="t-quiet t-num">
                {countText(month.ties.length, 'Spiel', 'Spiele')}
              </span>
            }
          />
          <MatchList label={`Spiele im ${month.label}`}>
            {month.ties.map((tie) => (
              <TieListCard
                key={tie.id}
                tie={tie}
                team={teamsById.get(tie.teamId)}
                venue={venuesById.get(tie.venueId)}
                nowMs={nowMs}
              />
            ))}
          </MatchList>
        </section>
      ))}
    </>
  );
}
