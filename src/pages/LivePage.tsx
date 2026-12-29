import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DataErrorCard } from '../components/layout/DataErrorCard';
import { DayRail } from '../components/live/DayRail';
import { Matchday } from '../components/live/Matchday';
import { MatchFreeDay } from '../components/live/MatchFreeDay';
import { SeasonReview } from '../components/live/SeasonReview';
import { useLeagueData } from '../context/LeagueDataContext';
import { LoadingState } from '../design/States';
import { useNow } from '../design/useNow';
import { buildLiveDateStrip, filterTiesForDate } from '../domain/liveDateStrip';
import { getBerlinDateKey } from '../domain/timezone';

/**
 * What happens in the halls on one day. `?date=2026-12-19` opens another day.
 * A day without a match shows the next match, an archive season its review.
 */
export function LivePage() {
  const {
    loading,
    error,
    isArchivedSeason,
    myTeamId,
    myTeam,
    ties,
    teamsById,
    reload,
  } = useLeagueData();
  const [searchParams] = useSearchParams();
  const nowMs = useNow();
  const todayKey = getBerlinDateKey(new Date(nowMs));

  const days = useMemo(
    () => buildLiveDateStrip(ties, todayKey, myTeamId),
    [ties, todayKey, myTeamId],
  );

  const wantedKey = searchParams.get('date');
  const dayKey =
    wantedKey && days.some((day) => day.dateKey === wantedKey) ? wantedKey : todayKey;

  const dayTies = useMemo(
    () => filterTiesForDate(ties, dayKey, todayKey, myTeamId, teamsById),
    [ties, dayKey, todayKey, myTeamId, teamsById],
  );

  const getDayLink = (dateKey: string) => {
    const next = new URLSearchParams(searchParams);
    if (dateKey === todayKey) next.delete('date');
    else next.set('date', dateKey);
    const query = next.toString();
    return query ? `/live?${query}` : '/live';
  };

  if (loading) return <LoadingState />;
  if (error) return <DataErrorCard message={error} onRetry={() => void reload()} />;
  if (isArchivedSeason) return <SeasonReview />;

  return (
    <>
      <DayRail
        days={days}
        currentKey={dayKey}
        myTeamName={myTeam?.shortName}
        getLink={getDayLink}
      />
      {dayTies.length > 0 ? (
        <Matchday
          key={dayKey}
          dayKey={dayKey}
          ties={dayTies}
          isToday={dayKey === todayKey}
          todayLink={getDayLink(todayKey)}
          nowMs={nowMs}
        />
      ) : (
        <MatchFreeDay nowMs={nowMs} />
      )}
    </>
  );
}
