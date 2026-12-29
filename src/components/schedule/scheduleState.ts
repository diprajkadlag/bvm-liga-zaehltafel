import { countText, getDateParts, type DateParts } from '../../design/tieView';
import { getBerlinDateKey, getBerlinMonthKey, formatGermanMonthYear } from '../../domain/timezone';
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
 * Picks the day index that the Karten view opens on:
 * - explicit `?day=` if it exists in the current filtered days
 * - `completed` filter: newest completed day (index 0 in descending order)
 * - archive season: latest match day of the season
 * - active season: next match day from today on, else latest match day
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
  if (status === 'completed') return 0;
  if (isArchivedSeason) {
    // Open at the penultimate match day if the very last day has only 1 match
    if (days.length >= 2 && (days[days.length - 1]?.ties.length ?? 0) <= 2) {
      return days.length - 2;
    }
    return days.length - 1;
  }
  const nextIdx = days.findIndex(
    (d) =>
      d.hasLive ||
      (d.dateKey >= todayKey &&
        d.ties.some(
          (t) =>
            t.status === 'scheduled' ||
            t.status === 'live' ||
            t.status === 'postponed',
        )),
  );
  if (nextIdx >= 0) return nextIdx;
  const fromToday = days.findIndex((d) => d.dateKey >= todayKey);
  if (fromToday >= 0) return fromToday;
  return days.length - 1;
}

/** Picks the initial month index for Liste view (next match month or start). */
export function findAnchorMonthIndex(
  months: ScheduleMonthGroup[],
  todayKey: string,
  status: StatusFilter,
  isArchivedSeason: boolean,
): number {
  if (months.length === 0) return 0;
  if (status === 'completed') return 0;
  if (isArchivedSeason) return Math.max(0, months.length - 2);
  const nextIdx = months.findIndex((m) =>
    m.ties.some(
      (t) =>
        t.status === 'live' ||
        (getBerlinDateKey(t.scheduledAt) >= todayKey &&
          (t.status === 'scheduled' || t.status === 'postponed')),
    ),
  );
  if (nextIdx >= 0) return nextIdx;
  const todayMonth = todayKey.slice(0, 7);
  const fromToday = months.findIndex((m) => m.key >= todayMonth);
  if (fromToday >= 0) return fromToday;
  return Math.max(0, months.length - 2);
}

/**
 * Computes initial [start, end) slice of groups starting at anchorIndex so the
 * anchored match day/month is ALWAYS the very first section on screen.
 */
export function computeInitialWindow<T extends { ties: Tie[] }>(
  groups: T[],
  anchorIdx: number,
  maxGroups: number,
  maxTies: number,
): [number, number] {
  if (groups.length === 0) return [0, 0];
  const start = Math.max(0, Math.min(anchorIdx, groups.length - 1));
  let end = start + 1;
  let total = groups[start]?.ties.length ?? 0;

  while (end < groups.length && end - start < maxGroups) {
    const nextCount = groups[end]?.ties.length ?? 0;
    if (total + nextCount > maxTies) break;
    total += nextCount;
    end += 1;
  }

  return [start, end];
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
  seasonLabel: string;
  isArchivedSeason: boolean;
}): { text: string; activeCount: number } {
  const {
    viewMode,
    selectedCategory,
    selectedTeamMeta,
    selectedVenue,
    selectedStatus,
    shownCount,
    hallCount,
    seasonLabel,
    isArchivedSeason,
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
    if (activeCount > 0) {
      return { text: `${parts.join(', ')}, ${hallWord}`, activeCount };
    }
    return {
      text: `${isArchivedSeason ? 'Archiv ' : ''}${seasonLabel}, ${hallWord}`,
      activeCount: 0,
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
  if (activeCount > 0) {
    return { text: `${parts.join(', ')}, ${count}`, activeCount };
  }
  return {
    text: `${isArchivedSeason ? 'Archiv ' : ''}${seasonLabel}, ${count}`,
    activeCount: 0,
  };
}

/* ---------- Back-button position memory (sessionStorage) ------------------ */

const SCROLL_STORAGE_KEY = 'bvm_zaehl_spielplan_pos_v1';

export interface SavedScheduleState {
  filterKey: string;
  viewMode: ScheduleViewMode;
  kartenWindow?: [number, number];
  listeWindow?: [number, number];
  scrollY: number;
  tieId?: string;
}

export function saveSchedulePosition(state: SavedScheduleState): void {
  try {
    sessionStorage.setItem(SCROLL_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore restricted storage contexts
  }
}

export function readSchedulePosition(
  filterKey: string,
  viewMode: ScheduleViewMode,
): SavedScheduleState | null {
  try {
    const raw = sessionStorage.getItem(SCROLL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedScheduleState>;
    if (parsed.filterKey !== filterKey || parsed.viewMode !== viewMode) {
      return null;
    }
    if (typeof parsed.scrollY !== 'number') return null;
    return {
      filterKey: parsed.filterKey,
      viewMode: parsed.viewMode,
      kartenWindow:
        Array.isArray(parsed.kartenWindow) && parsed.kartenWindow.length === 2
          ? [Number(parsed.kartenWindow[0]), Number(parsed.kartenWindow[1])]
          : undefined,
      listeWindow:
        Array.isArray(parsed.listeWindow) && parsed.listeWindow.length === 2
          ? [Number(parsed.listeWindow[0]), Number(parsed.listeWindow[1])]
          : undefined,
      scrollY: parsed.scrollY,
      tieId: typeof parsed.tieId === 'string' ? parsed.tieId : undefined,
    };
  } catch {
    return null;
  }
}
