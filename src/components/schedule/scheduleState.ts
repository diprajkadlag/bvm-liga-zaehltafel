import { countText, getDateParts, type DateParts } from '../../design/tieView';
import {
  formatGermanMonthYear,
  getBerlinDateKey,
  getBerlinMonthKey,
} from '../../domain/timezone';
import type { CategoryFilter, Team, Tie } from '../../types/domain';
import type { StatusFilter, VenueFilter } from './ScheduleFilters';

export type ScheduleViewMode =
  | 'karten'
  | 'liste'
  | 'kalender'
  | 'wochenende'
  | 'hallen';

export interface ScheduleDayGroup {
  dateKey: string;
  date: DateParts;
  ties: Tie[];
  hasLive: boolean;
  hasMyTeam: boolean;
}

export interface ScheduleMonthGroup {
  key: string;
  label: string;
  ties: Tie[];
}

export function groupTiesByDay(
  ties: Tie[],
  myTeamId: string | null,
): ScheduleDayGroup[] {
  const groups: ScheduleDayGroup[] = [];
  for (const tie of ties) {
    const dateKey = getBerlinDateKey(tie.scheduledAt);
    const last = groups[groups.length - 1];
    if (!last || last.dateKey !== dateKey) {
      groups.push({
        dateKey,
        date: getDateParts(dateKey),
        ties: [tie],
        hasLive: tie.status === 'live',
        hasMyTeam: myTeamId !== null && tie.teamId === myTeamId,
      });
    } else {
      last.ties.push(tie);
      if (tie.status === 'live') last.hasLive = true;
      if (myTeamId !== null && tie.teamId === myTeamId) last.hasMyTeam = true;
    }
  }
  return groups;
}

export function groupTiesByMonth(ties: Tie[]): ScheduleMonthGroup[] {
  const groups: ScheduleMonthGroup[] = [];
  for (const tie of ties) {
    const monthKey = getBerlinMonthKey(tie.scheduledAt);
    const last = groups[groups.length - 1];
    if (!last || last.key !== monthKey) {
      groups.push({
        key: monthKey,
        label: formatGermanMonthYear(tie.scheduledAt),
        ties: [tie],
      });
    } else {
      last.ties.push(tie);
    }
  }
  return groups;
}

/**
 * Index of the first match on today's matchday or the next coming matchday.
 * Returns 0 when all matches should show from the start (archive season,
 * non-"all" status filter, or no coming match left).
 */
export function findNextSplitIndex(
  ties: Tie[],
  todayKey: string,
  status: StatusFilter,
  isArchivedSeason: boolean,
): number {
  if (isArchivedSeason || status !== 'all' || ties.length === 0) return 0;
  const firstIdx = ties.findIndex(
    (t) => t.status === 'live' || getBerlinDateKey(t.scheduledAt) >= todayKey,
  );
  if (firstIdx <= 0) return 0;
  // Start at the beginning of that matchday so the day is never split in two
  const startDay = getBerlinDateKey(ties[firstIdx]!.scheduledAt);
  let start = firstIdx;
  while (start > 0 && getBerlinDateKey(ties[start - 1]!.scheduledAt) === startDay) {
    start -= 1;
  }
  return start;
}

/**
 * Picks the day index that the HangRail highlights:
 * - explicit `?day=` if it exists in the current filtered days
 * - `completed` filter or archive season: first day (index 0)
 * - active season: next matchday from today on, else first day (index 0)
 */
export function findAnchorDayIndex(
  days: ScheduleDayGroup[],
  todayKey: string,
  wantedDayKey: string | null,
  status: StatusFilter,
  isArchivedSeason: boolean,
): number {
  if (days.length === 0) return 0;
  if (wantedDayKey) {
    const found = days.findIndex((d) => d.dateKey === wantedDayKey);
    if (found >= 0) return found;
  }
  if (status === 'completed' || isArchivedSeason) return 0;
  const nextIdx = days.findIndex((d) => d.hasLive || d.dateKey >= todayKey);
  return nextIdx >= 0 ? nextIdx : 0;
}

/** Formats street + city without duplicating a street that is already in the hall name. */
export function formatVenueAddressRest(
  hallName: string,
  street: string,
  postalCode: string,
  city: string,
): string {
  const streetTrim = street.trim();
  const includeStreet =
    streetTrim.length > 0 &&
    !hallName.toLowerCase().includes(streetTrim.toLowerCase());
  const cityPart = `${postalCode} ${city}`.trim();
  return [includeStreet ? streetTrim : '', cityPart].filter(Boolean).join(', ');
}

export function buildFilterSummary(options: {
  viewMode: ScheduleViewMode;
  selectedCategory: CategoryFilter;
  selectedTeamMeta: Team | undefined;
  selectedVenue: VenueFilter;
  selectedStatus: StatusFilter;
  shownCount: number;
  hallCount: number;
}): { text: string; activeCount: number } {
  const {
    viewMode,
    selectedCategory,
    selectedTeamMeta,
    selectedVenue,
    selectedStatus,
    shownCount,
    hallCount,
  } = options;

  if (viewMode === 'hallen') {
    const parts: string[] = [];
    let activeCount = 0;
    if (selectedCategory === 'senioren') {
      parts.push('Senioren');
      activeCount += 1;
    } else if (selectedCategory === 'jugend') {
      parts.push('Jugend');
      activeCount += 1;
    }
    const hallWord = countText(hallCount, 'Halle', 'Hallen');
    return {
      text: activeCount > 0 ? `${parts.join(', ')}, ${hallWord}` : '',
      activeCount,
    };
  }

  const parts: string[] = [];
  let activeCount = 0;

  if (selectedTeamMeta) {
    parts.push(selectedTeamMeta.shortName);
    activeCount += 1;
  } else if (selectedCategory === 'senioren') {
    parts.push('Senioren');
    activeCount += 1;
  } else if (selectedCategory === 'jugend') {
    parts.push('Jugend');
    activeCount += 1;
  }

  if (viewMode !== 'wochenende') {
    if (selectedVenue === 'home') {
      parts.push('nur Heimspiele');
      activeCount += 1;
    } else if (selectedVenue === 'away') {
      parts.push('nur Auswärtsspiele');
      activeCount += 1;
    }

    if (selectedStatus === 'upcoming') {
      parts.push('anstehend');
      activeCount += 1;
    } else if (selectedStatus === 'completed') {
      parts.push('beendet');
      activeCount += 1;
    }
  }

  const count = countText(shownCount, 'Spiel', 'Spiele');
  return {
    text: activeCount > 0 ? `${parts.join(', ')}, ${count}` : '',
    activeCount,
  };
}

/* ---------- Earlier-matches open state per browser history visit ---------- */

const EARLIER_STORAGE_KEY = 'bvm_zaehl_sp_earlier_v1';

function readEarlierMap(): Record<string, boolean> {
  try {
    return JSON.parse(
      sessionStorage.getItem(EARLIER_STORAGE_KEY) ?? '{}',
    ) as Record<string, boolean>;
  } catch {
    return {};
  }
}

export function readEarlierOpen(
  historyKey: string,
  viewMode: 'karten' | 'liste',
  listKey: string,
): boolean {
  return Boolean(readEarlierMap()[`${historyKey}|${viewMode}|${listKey}`]);
}

export function writeEarlierOpen(
  historyKey: string,
  viewMode: 'karten' | 'liste',
  listKey: string,
  open: boolean,
): void {
  try {
    const map = readEarlierMap();
    const key = `${historyKey}|${viewMode}|${listKey}`;
    if (open) map[key] = true;
    else delete map[key];
    sessionStorage.setItem(EARLIER_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore restricted storage contexts
  }
}
