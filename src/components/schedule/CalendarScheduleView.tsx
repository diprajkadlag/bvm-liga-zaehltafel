import { useMemo, useState } from 'react';
import { Button, IconButton } from '../../design/Button';
import { IconChevronDown } from '../../design/icons';
import { NumberCard } from '../../design/NumberCard';
import { SectionHead } from '../../design/SectionHead';
import { EmptyState } from '../../design/States';
import { TeamMark } from '../../design/TeamMark';
import { countText, getDateParts, isRunning } from '../../design/tieView';
import {
  buildMonthGrid,
  findNextMatchDateKey,
  formatGermanMonthLabel,
  groupTiesByBerlinDate,
  pickInitialCalendarMonth,
  shiftYearMonth,
  type CalendarCell,
} from '../../domain/calendarGrid';
import { sortTeamsCanonical, type Team, type Tie, type Venue } from '../../types/domain';
import { useTodayKey } from '../live/useTodayKey';
import { TieMatchCard } from './TieMatchCard';

interface CalendarScheduleViewProps {
  ties: Tie[];
  teamsById: Map<string, Team>;
  venuesById: Map<string, Venue>;
  seasonId: string;
  /** Changes with each filter, so an empty month jumps to a month with matches */
  listKey: string;
  nowMs: number;
  myTeamId: string | null;
  onResetFilters: () => void;
}

const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'] as const;

/**
 * Wall of small number cards: only match days hang as cards on the week lines.
 * Tapping a day card highlights it and shows all matches of that day below.
 */
export function CalendarScheduleView({
  ties,
  teamsById,
  venuesById,
  seasonId,
  listKey,
  nowMs,
  myTeamId,
  onResetFilters,
}: CalendarScheduleViewProps) {
  const nowIso = useMemo(() => new Date(nowMs).toISOString(), [nowMs]);
  const todayKey = useTodayKey();

  const tiesByDate = useMemo(() => groupTiesByBerlinDate(ties), [ties]);

  const defaultMonth = useMemo(
    () => pickInitialCalendarMonth(ties, nowIso),
    [ties, nowIso],
  );

  const [calState, setCalState] = useState<{
    seasonId: string;
    listKey: string;
    month: { year: number; month: number } | null;
    selectedDateKey: string | null;
  }>({
    seasonId,
    listKey,
    month: null,
    selectedDateKey: null,
  });

  const storedMonth = calState.seasonId === seasonId ? calState.month : null;
  const storedPrefix = storedMonth
    ? `${storedMonth.year}-${String(storedMonth.month).padStart(2, '0')}-`
    : '';
  const storedMonthHasMatches =
    storedMonth !== null &&
    Array.from(tiesByDate.keys()).some((k) => k.startsWith(storedPrefix));

  // A filter can leave the current month without a match: jump to a month with matches
  const viewMonth =
    storedMonth && (calState.listKey === listKey || storedMonthHasMatches)
      ? storedMonth
      : defaultMonth;

  const selectedDateKey =
    calState.seasonId === seasonId && calState.listKey === listKey
      ? calState.selectedDateKey
      : null;

  const setViewMonth = (
    next:
      | { year: number; month: number }
      | ((prev: { year: number; month: number }) => {
          year: number;
          month: number;
        }),
  ) => {
    setCalState((prev) => {
      const base =
        prev.seasonId === seasonId && prev.month ? prev.month : defaultMonth;
      return {
        seasonId,
        listKey,
        month: typeof next === 'function' ? next(base) : next,
        selectedDateKey:
          prev.seasonId === seasonId && prev.listKey === listKey
            ? prev.selectedDateKey
            : null,
      };
    });
  };

  const setSelectedDateKey = (dateKey: string | null) => {
    setCalState((prev) => ({
      seasonId,
      listKey,
      month: prev.seasonId === seasonId ? prev.month : null,
      selectedDateKey: dateKey,
    }));
  };

  const allCells = useMemo(
    () => buildMonthGrid(viewMonth.year, viewMonth.month),
    [viewMonth],
  );

  const weeks = useMemo<CalendarCell[][]>(() => {
    const rows: CalendarCell[][] = [];
    for (let i = 0; i < allCells.length; i += 7) {
      rows.push(allCells.slice(i, i + 7));
    }
    return rows;
  }, [allCells]);

  const monthPrefix = `${viewMonth.year}-${String(viewMonth.month).padStart(2, '0')}-`;

  const monthMatchDates = useMemo(
    () =>
      Array.from(tiesByDate.keys())
        .filter((k) => k.startsWith(monthPrefix))
        .sort(),
    [tiesByDate, monthPrefix],
  );

  const nextMatchDateKey = useMemo(
    () => findNextMatchDateKey(ties, nowIso),
    [ties, nowIso],
  );

  const activeDateKey = useMemo(() => {
    if (
      selectedDateKey &&
      selectedDateKey.startsWith(monthPrefix) &&
      (tiesByDate.get(selectedDateKey)?.length ?? 0) > 0
    ) {
      return selectedDateKey;
    }
    if (
      nextMatchDateKey?.startsWith(monthPrefix) &&
      (tiesByDate.get(nextMatchDateKey)?.length ?? 0) > 0
    ) {
      return nextMatchDateKey;
    }
    return monthMatchDates[0] ?? null;
  }, [selectedDateKey, monthPrefix, tiesByDate, nextMatchDateKey, monthMatchDates]);

  const activeDayTies = useMemo(
    () => (activeDateKey ? tiesByDate.get(activeDateKey) ?? [] : []),
    [activeDateKey, tiesByDate],
  );

  const monthTieCount = useMemo(
    () =>
      monthMatchDates.reduce(
        (sum, key) => sum + (tiesByDate.get(key)?.length ?? 0),
        0,
      ),
    [monthMatchDates, tiesByDate],
  );

  const handleJumpNextMatchday = () => {
    setViewMonth(pickInitialCalendarMonth(ties, nowIso));
    setSelectedDateKey(nextMatchDateKey);
  };

  const isDefaultMonth =
    viewMonth.year === defaultMonth.year && viewMonth.month === defaultMonth.month;

  if (ties.length === 0) {
    return (
      <div className="court-section">
        <EmptyState
          title="Keine Spiele für diese Auswahl"
          action={<Button onClick={onResetFilters}>Alle Spiele zeigen</Button>}
        >
          <p>Mit den gewählten Filtern gibt es in dieser Saison kein Spiel.</p>
        </EmptyState>
      </div>
    );
  }

  return (
    <div>
      <section className="court-section" aria-label="Monatskalender">
        <div className="sp-cal-head">
          <div className="sp-cal-nav">
            <IconButton
              label="Vorheriger Monat"
              icon={<IconChevronDown className="rotate-90" />}
              onClick={() => {
                setViewMonth((m) => shiftYearMonth(m.year, m.month, -1));
                setSelectedDateKey(null);
              }}
            />
            <h2 className="t-h2 sp-cal-title">
              {formatGermanMonthLabel(viewMonth.year, viewMonth.month)}
            </h2>
            <IconButton
              label="Nächster Monat"
              icon={<IconChevronDown className="-rotate-90" />}
              onClick={() => {
                setViewMonth((m) => shiftYearMonth(m.year, m.month, 1));
                setSelectedDateKey(null);
              }}
            />
          </div>

          {!isDefaultMonth ? (
            <Button kind="line" onClick={handleJumpNextMatchday}>
              {nextMatchDateKey ? 'Nächster Spieltag' : 'Letzter Spieltag'}
            </Button>
          ) : (
            <span className="t-small t-quiet t-num max-sm:hidden">
              {countText(monthMatchDates.length, 'Spieltag', 'Spieltage')},{' '}
              {countText(monthTieCount, 'Spiel', 'Spiele')}
            </span>
          )}
        </div>

        <div className="sp-cal-weekdays" aria-hidden="true">
          {WEEKDAYS.map((wd) => (
            <span key={wd}>{wd}</span>
          ))}
        </div>

        <div className="sp-cal-weeks">
          {weeks.map((week) => (
            <div key={week[0]?.dateKey} className="sp-cal-week">
              {week.map((cell) => {
                const dayTies = tiesByDate.get(cell.dateKey) ?? [];
                const isToday = todayKey === cell.dateKey;

                if (dayTies.length === 0) {
                  return (
                    <div
                      key={cell.dateKey}
                      className="sp-cal-empty"
                      data-out={!cell.inCurrentMonth || undefined}
                      data-today={isToday || undefined}
                      aria-hidden="true"
                    >
                      <span>{cell.dayOfMonth}</span>
                    </div>
                  );
                }

                const isSelected = activeDateKey === cell.dateKey;
                const hasLive = dayTies.some((t) => isRunning(t, nowMs));
                const hasMyTeam =
                  myTeamId !== null && dayTies.some((t) => t.teamId === myTeamId);
                const dateParts = getDateParts(cell.dateKey);
                const uniqueTeams = sortTeamsCanonical(
                  Array.from(new Set(dayTies.map((t) => t.teamId)))
                    .map((id) => teamsById.get(id))
                    .filter((t): t is Team => Boolean(t)),
                );

                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    className="sp-cal-day"
                    data-out={!cell.inCurrentMonth || undefined}
                    aria-pressed={isSelected}
                    aria-label={`${dateParts.long}, ${countText(dayTies.length, 'Spiel', 'Spiele')}${hasLive ? ', live' : ''}`}
                    onClick={() => {
                      if (!cell.inCurrentMonth) {
                        setViewMonth({ year: cell.year, month: cell.month });
                      }
                      setSelectedDateKey(cell.dateKey);
                    }}
                  >
                    <NumberCard
                      value={cell.dayOfMonth}
                      tone={hasLive ? 'live' : isSelected ? 'bvm' : 'stock'}
                      rings
                    />
                    {hasMyTeam && <span className="sp-cal-day__mine" aria-hidden="true" />}
                    <span className="sp-cal-day__count" aria-hidden="true">
                      {dayTies.length} Sp.
                    </span>
                    <span className="sp-cal-day__marks" aria-hidden="true">
                      {uniqueTeams.slice(0, 3).map((tm) => (
                        <TeamMark key={tm.id} team={tm} size="s" colored />
                      ))}
                      {uniqueTeams.length > 3 && (
                        <span className="sp-cal-day__more">
                          +{uniqueTeams.length - 3}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        <div className="sp-cal-legend">
          <span>
            {monthMatchDates.length > 0
              ? `${countText(monthMatchDates.length, 'Spieltag', 'Spieltage')}, ${countText(monthTieCount, 'Spiel', 'Spiele')} in diesem Monat.`
              : 'In diesem Monat ist kein Spiel angesetzt.'}
          </span>
        </div>
      </section>

      <section className="court-section" aria-live="polite">
        {activeDateKey && activeDayTies.length > 0 ? (
          <>
            <SectionHead
              level={3}
              title={getDateParts(activeDateKey).long}
              action={
                <span className="t-quiet t-num">
                  {countText(activeDayTies.length, 'Spiel', 'Spiele')}
                </span>
              }
            />
            <div className="sp-day-list">
              {activeDayTies.map((tie) => (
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
          </>
        ) : (
          <EmptyState
            title={`Keine Spiele im ${formatGermanMonthLabel(viewMonth.year, viewMonth.month)}`}
            action={
              <Button onClick={handleJumpNextMatchday}>
                {nextMatchDateKey ? 'Zum nächsten Spieltag' : 'Zum letzten Spieltag'}
              </Button>
            }
          >
            <p>Wähle oben einen anderen Monat oder springe direkt zu einem Spieltag.</p>
          </EmptyState>
        )}
      </section>
    </div>
  );
}
