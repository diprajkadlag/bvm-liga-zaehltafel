import type { Team, Tie, Venue } from '../types/domain';
import { downloadFile } from './downloadFile';

const DEFAULT_DURATION_MINUTES = 180;

const BERLIN_PARTS_FMT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Berlin',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

const EUROPE_BERLIN_VTIMEZONE = [
  'BEGIN:VTIMEZONE',
  'TZID:Europe/Berlin',
  'BEGIN:DAYLIGHT',
  'TZOFFSETFROM:+0100',
  'TZOFFSETTO:+0200',
  'TZNAME:CEST',
  'DTSTART:19700329T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:+0200',
  'TZOFFSETTO:+0100',
  'TZNAME:CET',
  'DTSTART:19701025T030000',
  'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
  'END:STANDARD',
  'END:VTIMEZONE',
];

export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

/**
 * RFC 5545 line folding: splits lines longer than 75 UTF-8 octets using CRLF + single space.
 */
export function foldIcsLine(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;

  const parts: string[] = [];
  let current = '';
  let currentBytes = 0;
  let maxBytes = 75;

  for (const ch of line) {
    const chBytes = encoder.encode(ch).length;
    if (currentBytes + chBytes > maxBytes) {
      parts.push(current);
      current = ch;
      currentBytes = chBytes;
      maxBytes = 74; // Account for leading single space continuation octet
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }
  if (current) parts.push(current);
  return parts.join('\r\n ');
}

function formatBerlinLocalDateTime(date: Date): string {
  const parts = BERLIN_PARTS_FMT.formatToParts(date);
  const get = (type: string) =>
    parts.find((p) => p.type === type)?.value ?? '00';
  return `${get('year')}${get('month')}${get('day')}T${get('hour')}${get('minute')}${get('second')}`;
}

function formatUtcTimestamp(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');
  const ss = String(date.getUTCSeconds()).padStart(2, '0');
  return `${y}${m}${d}T${hh}${mm}${ss}Z`;
}

function formatVenueLocation(venue?: Venue): string {
  if (!venue) return '';
  const addr = [venue.street, `${venue.postalCode} ${venue.city}`.trim()]
    .filter(Boolean)
    .join(', ');
  return [venue.name, addr].filter(Boolean).join(', ');
}

export interface IcsEventInput {
  tie: Tie;
  team?: Team;
  venue?: Venue;
  seasonId: string;
  baseUrl?: string;
  durationMinutes?: number;
}

function stripIcsControlChars(value: string): string {
  return value.replace(/[\r\n]+/g, '').trim();
}

function buildMatchDeepLink(
  tieId: string,
  seasonId: string,
  baseUrl?: string,
): string {
  const origin =
    baseUrl ??
    (typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : 'https://diprajkadlag.github.io/bvm-liga/');
  const safeTieId = stripIcsControlChars(tieId);
  return `${stripIcsControlChars(origin)}#/match/${encodeURIComponent(safeTieId)}?season=${encodeURIComponent(seasonId)}`;
}

function buildEventLines(input: IcsEventInput, now: Date): string[] {
  const {
    tie,
    team,
    venue,
    seasonId,
    baseUrl,
    durationMinutes = DEFAULT_DURATION_MINUTES,
  } = input;
  const start = new Date(tie.scheduledAt);
  const end = new Date(start.getTime() + durationMinutes * 60_000);
  const displayVenue = tie.venueOverride ?? venue;
  const tag = tie.isHome ? '[Heim]' : '[Auswärts]';
  const statusPrefix =
    tie.status === 'postponed'
      ? '[Verlegt] '
      : tie.status === 'cancelled'
        ? '[Abgesagt] '
        : '';
  const summary = `${statusPrefix}${tag} ${tie.homeTeamName} vs. ${tie.awayTeamName}`;
  const location = formatVenueLocation(displayVenue);
  const deepLink = buildMatchDeepLink(tie.id, seasonId, baseUrl);
  const safeUid = `${stripIcsControlChars(tie.id)}@bvm-liga.de`;
  const dtStamp = formatUtcTimestamp(now);

  const descParts = [
    team?.division ? `Liga: ${team.division}` : 'Liga: BLV-NRW',
    `Spieltag: ${tie.matchday} (Saison ${tie.season})`,
  ];
  if (displayVenue?.notes) {
    descParts.push(`Hallenhinweis: ${displayVenue.notes}`);
  }
  descParts.push(`Spielbericht: ${deepLink}`);

  const lines = [
    'BEGIN:VEVENT',
    `UID:${safeUid}`,
    `DTSTAMP:${dtStamp}`,
    `LAST-MODIFIED:${dtStamp}`,
    // The higher number wins when the calendar already has this match, e.g. at its old time
    `SEQUENCE:${Math.floor(now.getTime() / 60_000)}`,
    `DTSTART;TZID=Europe/Berlin:${formatBerlinLocalDateTime(start)}`,
    `DTEND;TZID=Europe/Berlin:${formatBerlinLocalDateTime(end)}`,
    `SUMMARY:${escapeIcsText(summary)}`,
  ];
  if (location) {
    lines.push(`LOCATION:${escapeIcsText(location)}`);
  }
  lines.push(`DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`);
  lines.push(`URL:${deepLink}`);
  lines.push(
    tie.status === 'cancelled'
      ? 'STATUS:CANCELLED'
      : tie.status === 'postponed'
        ? 'STATUS:TENTATIVE'
        : 'STATUS:CONFIRMED',
  );
  lines.push('END:VEVENT');
  return lines;
}

export function buildCalendarIcs(
  inputs: IcsEventInput[],
  calendarName = 'BVM Liga Spielplan',
  now: Date = new Date(),
): string {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//1. BV Muelheim//BVM Liga Matchcenter//DE',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(calendarName)}`,
    'X-WR-TIMEZONE:Europe/Berlin',
    ...EUROPE_BERLIN_VTIMEZONE,
  ];

  for (const input of inputs) {
    if (Number.isNaN(new Date(input.tie.scheduledAt).getTime())) continue;
    lines.push(...buildEventLines(input, now));
  }

  lines.push('END:VCALENDAR');
  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
}

export function buildSingleTieIcs(input: IcsEventInput, now?: Date): string {
  const title = `${input.tie.homeTeamName} vs. ${input.tie.awayTeamName}`;
  return buildCalendarIcs([input], title, now);
}

export function buildScheduleIcs(options: {
  ties: Tie[];
  teamsById: Map<string, Team>;
  venuesById: Map<string, Venue>;
  seasonId: string;
  calendarName?: string;
  baseUrl?: string;
  now?: Date;
}): string {
  const {
    ties,
    teamsById,
    venuesById,
    seasonId,
    calendarName = 'BVM Liga Spielplan',
    baseUrl,
    now,
  } = options;
  const inputs: IcsEventInput[] = ties.map((tie) => ({
    tie,
    team: teamsById.get(tie.teamId),
    venue: venuesById.get(tie.venueId),
    seasonId,
    baseUrl,
  }));
  return buildCalendarIcs(inputs, calendarName, now);
}

export function downloadIcsFile(filename: string, content: string): void {
  downloadFile(
    new Blob([content], { type: 'text/calendar;charset=utf-8' }),
    filename.endsWith('.ics') ? filename : `${filename}.ics`,
  );
}
