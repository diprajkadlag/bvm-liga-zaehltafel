import type { Team, Tie } from '../types/domain';
import { getBerlinDateKey } from './timezone';

export interface LiveDateEntry {
  dateKey: string; // YYYY-MM-DD in Europe/Berlin
  label: string; // 'Heute' | 'Sa 19.12.' | 'Sa 16.1.'
  fullLabel: string; // 'Samstag, 16. Januar 2027'
  isToday: boolean;
  tieCount: number;
  hasLive: boolean;
  hasMyTeam: boolean;
}

const compactDatePartsFormatter = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin',
  weekday: 'short',
  day: 'numeric',
  month: 'numeric',
});

const fullDateHeadingFormatter = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin',
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/**
 * Formats a `YYYY-MM-DD` Berlin date key into a concise German tab label
 * such as `Sa 19.12.` or `Fr 8.1.`.
 */
export function formatCompactDateTabLabel(dateKey: string): string {
  const date = new Date(`${dateKey}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return dateKey;
  const parts = compactDatePartsFormatter.formatToParts(date);
  const weekday = (parts.find((p) => p.type === 'weekday')?.value ?? '').replace(
    /\.$/,
    '',
  );
  const day = parts.find((p) => p.type === 'day')?.value ?? '';
  const month = parts.find((p) => p.type === 'month')?.value ?? '';
  if (!weekday || !day || !month) return dateKey;
  return `${weekday} ${day}.${month}.`;
}

/**
 * Formats a `YYYY-MM-DD` Berlin date key into a full German heading
 * such as `Samstag, 16. Januar 2027`.
 */
export function formatFullDateHeading(dateKey: string): string {
  const date = new Date(`${dateKey}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return dateKey;
  return fullDateHeadingFormatter.format(date);
}

/**
 * Builds chronologically ordered matchday date entries for the Live page's
 * horizontal scrollable date strip, always including `todayKey`.
 */
export function buildLiveDateStrip(
  ties: Tie[],
  todayKey: string,
  myTeamId?: string | null,
): LiveDateEntry[] {
  const buckets = new Map<
    string,
    { tieCount: number; hasLive: boolean; hasMyTeam: boolean }
  >();

  buckets.set(todayKey, { tieCount: 0, hasLive: false, hasMyTeam: false });

  for (const tie of ties) {
    if (tie.status === 'cancelled') continue;
    const dateKeys = new Set([getBerlinDateKey(tie.scheduledAt)]);
    // The list of "Heute" also has every live tie of another date
    if (tie.status === 'live') dateKeys.add(todayKey);
    for (const key of dateKeys) {
      if (!key) continue;
      const bucket = buckets.get(key) ?? {
        tieCount: 0,
        hasLive: false,
        hasMyTeam: false,
      };
      bucket.tieCount += 1;
      if (tie.status === 'live') bucket.hasLive = true;
      if (myTeamId && tie.teamId === myTeamId) bucket.hasMyTeam = true;
      buckets.set(key, bucket);
    }
  }

  return Array.from(buckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dateKey, meta]) => {
      const isToday = dateKey === todayKey;
      return {
        dateKey,
        label: isToday ? 'Heute' : formatCompactDateTabLabel(dateKey),
        fullLabel: formatFullDateHeading(dateKey),
        isToday,
        tieCount: meta.tieCount,
        hasLive: meta.hasLive,
        hasMyTeam: meta.hasMyTeam,
      };
    });
}

/**
 * Returns the ties belonging to `dateKey` sorted with `myTeam` first, then
 * live ties, then kickoff time ascending, then canonical team number.
 *
 * "Heute" also shows every live tie of another date. Finished ties of today
 * stay in the list, so a matchday does not look empty in the evening.
 */
export function filterTiesForDate(
  ties: Tie[],
  dateKey: string,
  todayKey: string,
  myTeamId?: string | null,
  teamsById?: Map<string, Team>,
): Tie[] {
  const filtered = ties.filter(
    (t) =>
      (dateKey === todayKey && t.status === 'live') ||
      (t.status !== 'cancelled' && getBerlinDateKey(t.scheduledAt) === dateKey),
  );

  return filtered.sort((a, b) => {
    if (myTeamId) {
      const aMy = a.teamId === myTeamId ? 1 : 0;
      const bMy = b.teamId === myTeamId ? 1 : 0;
      if (aMy !== bMy) return bMy - aMy;
    }
    if (a.status === 'live' && b.status !== 'live') return -1;
    if (b.status === 'live' && a.status !== 'live') return 1;
    const timeDiff =
      new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime();
    if (timeDiff !== 0) return timeDiff;
    return (
      (teamsById?.get(a.teamId)?.number ?? 99) -
      (teamsById?.get(b.teamId)?.number ?? 99)
    );
  });
}
