import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';
import { useLocation, useNavigationType } from 'react-router-dom';
import { IconChevronDown } from '../../design/icons';
import { MatchList } from '../../design/MatchRow';
import { SectionHead } from '../../design/SectionHead';
import { countText } from '../../design/tieView';
import { getBerlinDateKey, getBerlinMonthKey } from '../../domain/timezone';
import type { Team, Tie, Venue } from '../../types/domain';
import { useSavedScrollY } from '../layout/usePageChange';
import type { StatusFilter } from './ScheduleFilters';
import {
  findNextSplitIndex,
  groupTiesByDay,
  groupTiesByMonth,
  readEarlierOpen,
  writeEarlierOpen,
} from './scheduleState';
import { TieListCard } from './TieListCard';
import { TieMatchCard } from './TieMatchCard';

interface ScheduleListProps {
  ties: Tie[];
  listKey: string;
  teamsById: Map<string, Team>;
  venuesById: Map<string, Venue>;
  nowMs: number;
  todayKey: string;
  selectedStatus: StatusFilter;
  isArchivedSeason: boolean;
}

const INITIAL_KARTEN = 12;
const STEP_KARTEN = 16;
const INITIAL_LISTE = 30;
const STEP_LISTE = 30;

/** Extends a slice count to the end of its last day or month so headings never show partial counts. */
function snapForwardCount(
  ties: Tie[],
  splitIndex: number,
  rawCount: number,
  groupKey: (tie: Tie) => string,
): number {
  const forwardTotal = ties.length - splitIndex;
  let count = Math.min(forwardTotal, rawCount);
  if (count <= 0 || count >= forwardTotal) return count;
  const boundaryKey = groupKey(ties[splitIndex + count - 1]!);
  while (
    count < forwardTotal &&
    groupKey(ties[splitIndex + count]!) === boundaryKey
  ) {
    count += 1;
  }
  return count;
}

/**
 * Shared state for Karten and Liste:
 * - Starts at today's or the next matchday with a button `Frühere Spiele (N)` above.
 * - Expanding earlier matches anchors the first upcoming item so text never jumps.
 * - Remembers open state per history entry for Back navigation.
 * - Progressively loads further matches on scroll (always on whole day/month boundaries,
 *   keeping the first view under 1,500 elements) and renders all matches on `beforeprint`.
 */
function useScheduleSlice({
  ties,
  listKey,
  viewMode,
  todayKey,
  selectedStatus,
  isArchivedSeason,
  wantedDayKey,
  initialForward,
  stepForward,
  heightPerMatch,
}: {
  ties: Tie[];
  listKey: string;
  viewMode: 'karten' | 'liste';
  todayKey: string;
  selectedStatus: StatusFilter;
  isArchivedSeason: boolean;
  wantedDayKey?: string | null;
  initialForward: number;
  stepForward: number;
  heightPerMatch: number;
}) {
  const { key: historyKey } = useLocation();
  const isPop = useNavigationType() === 'POP';
  const savedY = useSavedScrollY();

  const splitIndex = useMemo(
    () => findNextSplitIndex(ties, todayKey, selectedStatus, isArchivedSeason),
    [ties, todayKey, selectedStatus, isArchivedSeason],
  );

  const wantedInEarlier = useMemo(() => {
    if (!wantedDayKey || splitIndex === 0) return false;
    return ties
      .slice(0, splitIndex)
      .some((t) => getBerlinDateKey(t.scheduledAt) === wantedDayKey);
  }, [ties, splitIndex, wantedDayKey]);

  const [isPrinting, setIsPrinting] = useState(false);
  const [earlierState, setEarlierState] = useState(() => ({
    listKey,
    open: isPop && readEarlierOpen(historyKey, viewMode, listKey),
  }));

  const showEarlier =
    splitIndex === 0 ||
    isPrinting ||
    wantedInEarlier ||
    (earlierState.listKey === listKey && earlierState.open);

  const forwardTotal = ties.length - splitIndex;

  // Ensure a requested day in the upcoming half is drawn immediately
  const minForWantedDay = useMemo(() => {
    if (!wantedDayKey || wantedInEarlier) return 0;
    let lastMatchIdx = -1;
    for (let i = splitIndex; i < ties.length; i++) {
      if (getBerlinDateKey(ties[i]!.scheduledAt) === wantedDayKey) {
        lastMatchIdx = i;
      }
    }
    return lastMatchIdx >= splitIndex ? lastMatchIdx - splitIndex + 1 : 0;
  }, [ties, splitIndex, wantedDayKey, wantedInEarlier]);

  const minForSavedScroll = useMemo(() => {
    if (savedY <= 0) return 0;
    const neededTotal =
      Math.ceil((savedY + window.innerHeight) / heightPerMatch) + 6;
    return showEarlier ? Math.max(0, neededTotal - splitIndex) : neededTotal;
  }, [savedY, heightPerMatch, showEarlier, splitIndex]);

  const [forwardState, setForwardState] = useState(() => ({
    listKey,
    count: initialForward,
  }));

  const rawForward =
    forwardState.listKey === listKey ? forwardState.count : initialForward;
  const targetForward = Math.max(rawForward, minForWantedDay, minForSavedScroll);
  const groupKey = useMemo(
    () =>
      viewMode === 'karten'
        ? (tie: Tie) => getBerlinDateKey(tie.scheduledAt)
        : (tie: Tie) => getBerlinMonthKey(tie.scheduledAt),
    [viewMode],
  );
  const shownForward = isPrinting
    ? forwardTotal
    : snapForwardCount(ties, splitIndex, targetForward, groupKey);
  const remainingForward = forwardTotal - shownForward;

  const anchorRef = useRef<HTMLElement | null>(null);
  const pendingTopRef = useRef<number | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  // Print always renders every match in the season. A layout effect listens from
  // the first moment, so no print can come too early.
  useLayoutEffect(() => {
    const onBeforePrint = () => flushSync(() => setIsPrinting(true));
    const onAfterPrint = () => setIsPrinting(false);
    window.addEventListener('beforeprint', onBeforePrint);
    window.addEventListener('afterprint', onAfterPrint);
    return () => {
      window.removeEventListener('beforeprint', onBeforePrint);
      window.removeEventListener('afterprint', onAfterPrint);
    };
  }, []);

  // Load more upcoming matches seamlessly as the user scrolls near the bottom
  useEffect(() => {
    if (remainingForward <= 0) return;
    const sentinel = sentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        setForwardState((prev) => ({
          listKey,
          count:
            (prev.listKey === listKey ? prev.count : initialForward) +
            stepForward,
        }));
      },
      { rootMargin: '250px 0px' },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [remainingForward, listKey, initialForward, stepForward]);

  // Keep the first upcoming element at the exact same viewport Y after expanding earlier matches
  useLayoutEffect(() => {
    if (pendingTopRef.current === null || !anchorRef.current) return;
    const afterTop = anchorRef.current.getBoundingClientRect().top;
    const delta = afterTop - pendingTopRef.current;
    pendingTopRef.current = null;
    if (Math.abs(delta) > 0.5) {
      window.scrollBy({ top: delta, behavior: 'instant' });
    }
  }, [showEarlier]);

  const openEarlier = () => {
    pendingTopRef.current =
      anchorRef.current?.getBoundingClientRect().top ?? null;
    writeEarlierOpen(historyKey, viewMode, listKey, true);
    setEarlierState({ listKey, open: true });
  };

  const loadMoreForward = () => {
    setForwardState({
      listKey,
      count: shownForward + stepForward,
    });
  };

  const visibleTies = useMemo(
    () =>
      showEarlier
        ? ties.slice(0, splitIndex + shownForward)
        : ties.slice(splitIndex, splitIndex + shownForward),
    [ties, showEarlier, splitIndex, shownForward],
  );

  const firstUpcomingTieId = ties[splitIndex]?.id ?? null;

  return {
    splitIndex,
    showEarlier,
    visibleTies,
    remainingForward,
    firstUpcomingTieId,
    anchorRef,
    sentinelRef,
    openEarlier,
    loadMoreForward,
  };
}

/**
 * View "Karten": starts at today or the next matchday with `Frühere Spiele (N)` above.
 */
export function ScheduleKartenList({
  ties,
  listKey,
  teamsById,
  venuesById,
  nowMs,
  todayKey,
  selectedStatus,
  isArchivedSeason,
  myTeamId,
  wantedDayKey,
}: ScheduleListProps & {
  myTeamId: string | null;
  wantedDayKey: string | null;
}) {
  const {
    splitIndex,
    showEarlier,
    visibleTies,
    remainingForward,
    firstUpcomingTieId,
    anchorRef,
    sentinelRef,
    openEarlier,
    loadMoreForward,
  } = useScheduleSlice({
    ties,
    listKey,
    viewMode: 'karten',
    todayKey,
    selectedStatus,
    isArchivedSeason,
    wantedDayKey,
    initialForward: INITIAL_KARTEN,
    stepForward: STEP_KARTEN,
    heightPerMatch: 208,
  });

  const dayGroups = useMemo(
    () => groupTiesByDay(visibleTies, myTeamId),
    [visibleTies, myTeamId],
  );

  const firstUpcomingDayKey = useMemo(() => {
    if (!firstUpcomingTieId) return null;
    const match = ties.find((t) => t.id === firstUpcomingTieId);
    return match ? getBerlinDateKey(match.scheduledAt) : null;
  }, [ties, firstUpcomingTieId]);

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
      {!showEarlier && splitIndex > 0 && (
        <div className="sp-window-bar no-print">
          <button
            type="button"
            className="sp-window-btn"
            onClick={openEarlier}
          >
            <span className="sp-window-btn__lead">
              <IconChevronDown className="rotate-180" />
              <span>Frühere Spiele ({splitIndex})</span>
            </span>
          </button>
        </div>
      )}

      {dayGroups.map((day) => (
        <section
          key={day.dateKey}
          ref={
            day.dateKey === firstUpcomingDayKey
              ? (el) => {
                  anchorRef.current = el;
                }
              : undefined
          }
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

      {remainingForward > 0 && (
        <div ref={sentinelRef} className="sp-window-bar no-print">
          <button
            type="button"
            className="sp-window-btn"
            onClick={loadMoreForward}
          >
            <span className="sp-window-btn__lead">
              <IconChevronDown />
              <span>Weitere Spiele ({remainingForward})</span>
            </span>
          </button>
        </div>
      )}
    </>
  );
}

/**
 * View "Liste": starts at today or the next matchday with `Frühere Spiele (N)` above.
 */
export function ScheduleListeRows({
  ties,
  listKey,
  teamsById,
  venuesById,
  nowMs,
  todayKey,
  selectedStatus,
  isArchivedSeason,
}: ScheduleListProps) {
  const {
    splitIndex,
    showEarlier,
    visibleTies,
    remainingForward,
    firstUpcomingTieId,
    anchorRef,
    sentinelRef,
    openEarlier,
    loadMoreForward,
  } = useScheduleSlice({
    ties,
    listKey,
    viewMode: 'liste',
    todayKey,
    selectedStatus,
    isArchivedSeason,
    initialForward: INITIAL_LISTE,
    stepForward: STEP_LISTE,
    heightPerMatch: 82,
  });

  const monthGroups = useMemo(
    () => groupTiesByMonth(visibleTies),
    [visibleTies],
  );

  return (
    <>
      {!showEarlier && splitIndex > 0 && (
        <div className="sp-window-bar no-print">
          <button
            type="button"
            className="sp-window-btn"
            onClick={openEarlier}
          >
            <span className="sp-window-btn__lead">
              <IconChevronDown className="rotate-180" />
              <span>Frühere Spiele ({splitIndex})</span>
            </span>
          </button>
        </div>
      )}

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
                rowRef={
                  tie.id === firstUpcomingTieId
                    ? (el) => {
                        anchorRef.current = el;
                      }
                    : undefined
                }
              />
            ))}
          </MatchList>
        </section>
      ))}

      {remainingForward > 0 && (
        <div ref={sentinelRef} className="sp-window-bar no-print">
          <button
            type="button"
            className="sp-window-btn"
            onClick={loadMoreForward}
          >
            <span className="sp-window-btn__lead">
              <IconChevronDown />
              <span>Weitere Spiele ({remainingForward})</span>
            </span>
          </button>
        </div>
      )}
    </>
  );
}
