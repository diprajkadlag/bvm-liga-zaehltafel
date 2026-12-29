import type { Venue } from '../types/domain';

const BERLIN_TZ = 'Europe/Berlin';

const dateKeyFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: BERLIN_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const germanDateFormatter = new Intl.DateTimeFormat('de-DE', {
  timeZone: BERLIN_TZ,
  weekday: 'short',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

const germanShortDateFormatter = new Intl.DateTimeFormat('de-DE', {
  timeZone: BERLIN_TZ,
  weekday: 'short',
  day: '2-digit',
  month: '2-digit',
});

const germanTimeFormatter = new Intl.DateTimeFormat('de-DE', {
  timeZone: BERLIN_TZ,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const germanMonthYearFormatter = new Intl.DateTimeFormat('de-DE', {
  timeZone: BERLIN_TZ,
  month: 'long',
  year: 'numeric',
});

const germanTimestampFormatter = new Intl.DateTimeFormat('de-DE', {
  timeZone: BERLIN_TZ,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const germanSecondsFormatter = new Intl.DateTimeFormat('de-DE', {
  timeZone: BERLIN_TZ,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

const germanSyncStampFormatter = new Intl.DateTimeFormat('de-DE', {
  timeZone: BERLIN_TZ,
  weekday: 'short',
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/**
 * Returns `YYYY-MM-DD` strictly evaluated in `Europe/Berlin`.
 */
export function getBerlinDateKey(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return '';
  return dateKeyFormatter.format(d);
}

/**
 * Returns `YYYY-MM` in `Europe/Berlin` for chronological schedule grouping.
 */
export function getBerlinMonthKey(date: Date | string): string {
  return getBerlinDateKey(date).slice(0, 7);
}

export function isMatchTodayBerlin(iso: string, now: Date = new Date()): boolean {
  const matchKey = getBerlinDateKey(iso);
  if (!matchKey) return false;
  return matchKey === getBerlinDateKey(now);
}

export function formatGermanDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return germanDateFormatter.format(d);
}

export function formatGermanShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return germanShortDateFormatter.format(d);
}

export function formatGermanTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${germanTimeFormatter.format(d)} Uhr`;
}

export function formatGermanMonthYear(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return germanMonthYearFormatter.format(d);
}

export function formatGermanTimestamp(date: Date | string = new Date()): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return '';
  return `${germanTimestampFormatter.format(d)} Uhr`;
}

/** Date and start time in the header of the match report: `Sa 19.12.2026 17:00`. */
export function formatReportDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const date = germanDateFormatter.format(d).replace(/[.,]+ /, ' ');
  return `${date} ${germanTimeFormatter.format(d)}`;
}

/** Moment of a signature, to the second: `19.12.2026, 19:41:37`. */
export function formatGermanTimestampWithSeconds(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return '';
  return germanSecondsFormatter.format(d);
}

/**
 * Formats an ISO timestamp into a compact German sync label in Europe/Berlin
 * such as `Mo., 28.12., 12:03`.
 */
export function formatGermanSyncStamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const parts = germanSyncStampFormatter.formatToParts(d);
  const weekday = (parts.find((p) => p.type === 'weekday')?.value ?? '').replace(
    /\.$/,
    '',
  );
  const day = parts.find((p) => p.type === 'day')?.value ?? '';
  const month = parts.find((p) => p.type === 'month')?.value ?? '';
  const hour = parts.find((p) => p.type === 'hour')?.value ?? '';
  const minute = parts.find((p) => p.type === 'minute')?.value ?? '';
  if (!weekday || !day || !month || !hour || !minute) return '';
  return `${weekday}., ${day}.${month}., ${hour}:${minute}`;
}

/**
 * Returns the latest valid ISO `updatedAt` timestamp across dataset collections.
 */
export function getLatestSyncTimestamp(
  sources: { updatedAt?: string }[][],
): string | null {
  let latestMs = -Infinity;
  let latestIso: string | null = null;
  for (const list of sources) {
    for (const item of list) {
      if (!item.updatedAt) continue;
      const ms = new Date(item.updatedAt).getTime();
      if (!Number.isNaN(ms) && ms > latestMs) {
        latestMs = ms;
        latestIso = item.updatedAt;
      }
    }
  }
  return latestIso;
}

export function formatIsoDateForFilename(iso: string): string {
  const key = getBerlinDateKey(iso);
  return key || 'datum';
}

export interface CountdownParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  isPast: boolean;
}

export function getCountdownParts(
  targetIso: string,
  now: Date = new Date(),
): CountdownParts {
  const targetMs = new Date(targetIso).getTime();
  const diffMs = targetMs - now.getTime();
  if (Number.isNaN(targetMs) || diffMs <= 0) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, isPast: true };
  }
  const totalSeconds = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return { days, hours, minutes, seconds, isPast: false };
}

export function buildGoogleMapsUrl(venue: Venue): string {
  const query = [venue.name, venue.street, `${venue.postalCode} ${venue.city}`]
    .filter(Boolean)
    .join(', ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}
