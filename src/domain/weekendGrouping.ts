import type { Tie, Venue } from '../types/domain';
import { getBerlinDateKey } from './timezone';

export interface HomeHallCluster {
  dateKey: string;
  dateLabel: string;
  venueId: string;
  venueName: string;
  ties: Tie[];
}

export interface WeekendGroup {
  key: string;
  label: string;
  startDateKey: string;
  endDateKey: string;
  ties: Tie[];
  homeHallClusters: HomeHallCluster[];
}

const BERLIN_DAY_LABEL = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin',
  weekday: 'short',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

function toBerlinDateKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '1970-01-01';
  return getBerlinDateKey(d);
}

function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const utc = new Date(Date.UTC(y!, m! - 1, d! + deltaDays));
  const yy = utc.getUTCFullYear();
  const mm = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(utc.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function getIsoWeekdayFromDateKey(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  const jsDay = new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay();
  return jsDay === 0 ? 7 : jsDay; // Mon=1 .. Sun=7
}

function getWeekendStartFriday(dateKey: string): string {
  const isoDay = getIsoWeekdayFromDateKey(dateKey);
  if (isoDay === 5) return dateKey; // Friday
  if (isoDay === 6) return addDaysToDateKey(dateKey, -1); // Saturday -> Fri
  if (isoDay === 7) return addDaysToDateKey(dateKey, -2); // Sunday -> Fri
  // Mon attaches to the preceding Fri–Sun block; Tue–Thu attach to the upcoming Fri–Sun block
  if (isoDay === 1) return addDaysToDateKey(dateKey, -3);
  return addDaysToDateKey(dateKey, 5 - isoDay);
}

function formatShortGermanDateKey(dateKey: string, includeYear = false): string {
  const [y, m, d] = dateKey.split('-');
  return includeYear ? `${d}.${m}.${y}` : `${d}.${m}.`;
}

export function groupTiesByWeekend(
  ties: Tie[],
  venuesById: Map<string, Venue>,
): WeekendGroup[] {
  const sorted = [...ties].sort(
    (a, b) =>
      new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime(),
  );

  const buckets = new Map<string, Tie[]>();
  for (const tie of sorted) {
    const dateKey = toBerlinDateKey(tie.scheduledAt);
    const fridayKey = getWeekendStartFriday(dateKey);
    const list = buckets.get(fridayKey);
    if (list) {
      list.push(tie);
    } else {
      buckets.set(fridayKey, [tie]);
    }
  }

  return Array.from(buckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([fridayKey, groupTies]) => {
      const sundayKey = addDaysToDateKey(fridayKey, 2);
      const label = `${formatShortGermanDateKey(fridayKey)} – ${formatShortGermanDateKey(sundayKey, true)}`;

      // Detect home-hall clusters (>= 2 BVM home ties at same hall on same day)
      const clusterMap = new Map<string, Tie[]>();
      for (const tie of groupTies) {
        if (!tie.isHome || tie.status === 'cancelled') continue;
        const dk = toBerlinDateKey(tie.scheduledAt);
        const ck = `${dk}__${tie.venueId}`;
        const list = clusterMap.get(ck);
        if (list) list.push(tie);
        else clusterMap.set(ck, [tie]);
      }

      const homeHallClusters: HomeHallCluster[] = [];
      for (const [ck, clusterTies] of clusterMap.entries()) {
        if (clusterTies.length < 2) continue;
        const [dateKey, venueId] = ck.split('__') as [string, string];
        const venue = clusterTies[0]?.venueOverride ?? venuesById.get(venueId);
        homeHallClusters.push({
          dateKey,
          dateLabel: BERLIN_DAY_LABEL.format(new Date(clusterTies[0]!.scheduledAt)),
          venueId,
          venueName: venue ? `${venue.name}, ${venue.street}` : 'Heimhalle',
          ties: clusterTies,
        });
      }

      homeHallClusters.sort((a, b) => a.dateKey.localeCompare(b.dateKey));

      return {
        key: fridayKey,
        label,
        startDateKey: fridayKey,
        endDateKey: sundayKey,
        ties: groupTies,
        homeHallClusters,
      };
    });
}
