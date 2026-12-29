import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useLeagueData } from '../../context/LeagueDataContext';
import { Button, ExternalButton } from '../../design/Button';
import { IconChevronDown, IconPin } from '../../design/icons';
import { SectionHead } from '../../design/SectionHead';
import { EmptyState } from '../../design/States';
import { StatusTag } from '../../design/StatusTag';
import { TeamMark } from '../../design/TeamMark';
import { countText, getDateParts, getHallName } from '../../design/tieView';
import { buildGoogleMapsUrl, getBerlinDateKey } from '../../domain/timezone';
import type { WeekendGroup } from '../../domain/weekendGrouping';
import type { Hall, Team, Tie } from '../../types/domain';
import { formatVenueAddressRest } from './scheduleState';
import { TieMatchCard } from './TieMatchCard';

interface WeekendScheduleViewProps {
  weekends: WeekendGroup[];
  activeIndex: number;
  teamsById: Map<string, Team>;
  venuesById: Map<string, Hall>;
  nowMs: number;
  onSelectWeekend: (weekendKey: string) => void;
  onResetFilters: () => void;
}

interface HallScheduleGroup {
  venueId: string;
  hall: Hall | undefined;
  isHomeHall: boolean;
  ties: Tie[];
}

/**
 * One weekend on one screen: chronological timeline sorted by time and hall
 * on the left, all halls used on this weekend on the right.
 */
export function WeekendScheduleView({
  weekends,
  activeIndex,
  teamsById,
  venuesById,
  nowMs,
  onSelectWeekend,
  onResetFilters,
}: WeekendScheduleViewProps) {
  const { withSeasonParam } = useLeagueData();
  const weekend = weekends[activeIndex];

  const { dayBuckets, hallBuckets, homeCount, awayCount } = useMemo(() => {
    if (!weekend) {
      return {
        dayBuckets: [],
        hallBuckets: [] as HallScheduleGroup[],
        homeCount: 0,
        awayCount: 0,
      };
    }

    // Sort by kickoff time, then home halls first, then hall name, then team number
    const sorted = [...weekend.ties].sort((a, b) => {
      const timeDiff = a.scheduledAt.localeCompare(b.scheduledAt);
      if (timeDiff !== 0) return timeDiff;
      if (a.isHome !== b.isHome) return a.isHome ? -1 : 1;
      const hallA = getHallName(a.venueOverride ?? venuesById.get(a.venueId) ?? {
        id: '',
        name: '',
        street: '',
        postalCode: '',
        city: '',
      });
      const hallB = getHallName(b.venueOverride ?? venuesById.get(b.venueId) ?? {
        id: '',
        name: '',
        street: '',
        postalCode: '',
        city: '',
      });
      const hallCmp = hallA.localeCompare(hallB, 'de');
      if (hallCmp !== 0) return hallCmp;
      return (teamsById.get(a.teamId)?.number ?? 99) - (teamsById.get(b.teamId)?.number ?? 99);
    });

    const days: Array<{ dateKey: string; ties: Tie[] }> = [];
    for (const tie of sorted) {
      const key = getBerlinDateKey(tie.scheduledAt);
      const last = days[days.length - 1];
      if (!last || last.dateKey !== key) {
        days.push({ dateKey: key, ties: [tie] });
      } else {
        last.ties.push(tie);
      }
    }

    const byHall = new Map<string, HallScheduleGroup>();
    for (const tie of sorted) {
      const baseHall = venuesById.get(tie.venueId);
      const resolvedHall: Hall | undefined = tie.venueOverride
        ? { ...tie.venueOverride, isHomeHall: baseHall?.isHomeHall }
        : baseHall;
      const hallKey = resolvedHall?.id ?? tie.venueId;
      const existing = byHall.get(hallKey);
      if (existing) {
        existing.ties.push(tie);
      } else {
        byHall.set(hallKey, {
          venueId: hallKey,
          hall: resolvedHall,
          isHomeHall: Boolean(resolvedHall?.isHomeHall || tie.isHome),
          ties: [tie],
        });
      }
    }

    const halls = Array.from(byHall.values()).sort((a, b) => {
      if (a.isHomeHall !== b.isHomeHall) return a.isHomeHall ? -1 : 1;
      return (a.ties[0]?.scheduledAt ?? '').localeCompare(
        b.ties[0]?.scheduledAt ?? '',
      );
    });

    const home = sorted.filter((t) => t.isHome).length;
    return {
      dayBuckets: days,
      hallBuckets: halls,
      homeCount: home,
      awayCount: sorted.length - home,
    };
  }, [weekend, venuesById, teamsById]);

  if (!weekend) {
    return (
      <div className="court-section">
        <EmptyState
          title="Keine Spiele für diese Auswahl"
          action={<Button onClick={onResetFilters}>Alle Spiele zeigen</Button>}
        >
          <p>Mit den gewählten Filtern gibt es in dieser Saison kein Wochenende.</p>
        </EmptyState>
      </div>
    );
  }

  const prevWeekend = activeIndex > 0 ? weekends[activeIndex - 1] : undefined;
  const nextWeekend =
    activeIndex < weekends.length - 1 ? weekends[activeIndex + 1] : undefined;

  return (
    <div className="court-split">
      <div>
        <section className="court-section" aria-labelledby="sp-we-title">
          <SectionHead
            id="sp-we-title"
            title={`Wochenende ${weekend.label}`}
            action={
              <span className="t-quiet t-num">
                {countText(weekend.ties.length, 'Spiel', 'Spiele')}
              </span>
            }
          />
          <p className="court-pad t-quiet -mt-1 pb-4">
            {homeCount > 0 && awayCount > 0
              ? `${countText(homeCount, 'Heimspiel', 'Heimspiele')}, ${countText(awayCount, 'Auswärtsspiel', 'Auswärtsspiele')} in ${countText(hallBuckets.length, 'Halle', 'Hallen')}.`
              : homeCount > 0
                ? `${countText(homeCount, 'Heimspiel', 'Heimspiele')} in ${countText(hallBuckets.length, 'Halle', 'Hallen')}.`
                : `${countText(awayCount, 'Auswärtsspiel', 'Auswärtsspiele')} in ${countText(hallBuckets.length, 'Halle', 'Hallen')}.`}
          </p>

          {weekend.homeHallClusters.map((cluster) => {
            const hall = venuesById.get(cluster.venueId);
            const dateParts = getDateParts(cluster.dateKey);
            const hallTitle = hall ? getHallName(hall) : cluster.venueName;
            const addrRest = hall
              ? formatVenueAddressRest(
                  hallTitle,
                  hall.street,
                  hall.postalCode,
                  hall.city,
                )
              : '';
            return (
              <div
                key={`${cluster.dateKey}-${cluster.venueId}`}
                className="sp-we-cluster on-plate"
              >
                <p className="t-h3">Heimspieltag: {hallTitle}</p>
                <p className="t-small t-quiet mt-0.5">
                  {dateParts.long}
                  {addrRest ? `, ${addrRest}` : ''}
                </p>
                <ul className="sp-we-cluster__list">
                  {cluster.ties.map((ct) => {
                    const team = teamsById.get(ct.teamId);
                    const when = getDateParts(ct.scheduledAt);
                    return (
                      <li key={ct.id}>
                        <Link
                          to={withSeasonParam(`/match/${ct.id}`)}
                          className="sp-we-cluster__link"
                        >
                          <span className="t-num font-bold">
                            {when.time}&nbsp;Uhr
                          </span>
                          {team && <TeamMark team={team} size="s" />}
                          <span className="sp-team-wrap min-w-0 font-semibold" lang="de">
                            {team?.shortName ?? ct.homeTeamName} gegen{' '}
                            {ct.opponentName}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </section>

        {dayBuckets.map((bucket) => (
          <section key={bucket.dateKey} className="court-section">
            <SectionHead
              level={3}
              title={getDateParts(bucket.dateKey).long}
              action={
                <span className="t-quiet t-num">
                  {countText(bucket.ties.length, 'Spiel', 'Spiele')}
                </span>
              }
            />
            <div className="sp-day-list">
              {bucket.ties.map((tie) => (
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

        {(prevWeekend || nextWeekend) && (
          <div className="sp-we-nav">
            {prevWeekend ? (
              <Button
                kind="line"
                icon={<IconChevronDown className="rotate-90" />}
                onClick={() => onSelectWeekend(prevWeekend.key)}
              >
                Vorheriges ({prevWeekend.label.split(' – ')[0]})
              </Button>
            ) : (
              <span />
            )}
            {nextWeekend && (
              <Button
                kind="line"
                icon={<IconChevronDown className="-rotate-90" />}
                onClick={() => onSelectWeekend(nextWeekend.key)}
              >
                Nächstes ({nextWeekend.label.split(' – ')[0]})
              </Button>
            )}
          </div>
        )}
      </div>

      <aside className="court-side" aria-labelledby="sp-we-halls">
        <section className="court-section sp-side-sticky">
          <SectionHead
            id="sp-we-halls"
            title="Hallen am Wochenende"
            action={
              <span className="t-quiet t-num">
                {countText(hallBuckets.length, 'Halle', 'Hallen')}
              </span>
            }
          />
          <ul className="sp-we-hall-list">
            {hallBuckets.map((group) => (
              <li key={group.venueId} className="sp-we-hall-item">
                <div className="sp-hall__head">
                  <div>
                    <h3 className="t-h3">
                      {group.hall ? getHallName(group.hall) : 'Spielort offen'}
                    </h3>
                    {group.hall && (
                      <p className="t-small t-quiet mt-0.5">
                        {group.hall.street ? `${group.hall.street}, ` : ''}
                        {group.hall.postalCode} {group.hall.city}
                      </p>
                    )}
                  </div>
                  {group.isHomeHall && <StatusTag kind="win">Heim</StatusTag>}
                </div>

                <ul className="sp-we-hall-times">
                  {group.ties.map((tie) => {
                    const team = teamsById.get(tie.teamId);
                    const when = getDateParts(tie.scheduledAt);
                    return (
                      <li key={tie.id}>
                        <Link
                          to={withSeasonParam(`/match/${tie.id}`)}
                        >
                          <span className="t-num shrink-0 font-bold">
                            {when.weekday} {when.time}
                          </span>
                          <span className="sp-team-wrap min-w-0" lang="de">
                            <strong>{team?.shortName ?? tie.teamId}</strong> gegen{' '}
                            {tie.opponentName}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>

                {group.hall && (
                  <div>
                    <ExternalButton
                      href={buildGoogleMapsUrl(group.hall)}
                      kind="line"
                      icon={<IconPin />}
                    >
                      Route
                    </ExternalButton>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      </aside>
    </div>
  );
}
