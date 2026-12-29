import { describe, expect, it } from 'vitest';
import type { Team, Tie, Venue } from '../types/domain';
import {
  buildScheduleIcs,
  buildSingleTieIcs,
  escapeIcsText,
  foldIcsLine,
} from '../utils/icsExport';

const sampleVenue: Venue = {
  id: 'ludwig-wolker',
  name: 'Sporthalle, Nord',
  street: 'Ludwig-Wolker-Str. 35; Eingang A',
  postalCode: '45468',
  city: 'Mülheim an der Ruhr',
  notes: 'Parkplatz hinter der Schule\nBitte Hallenschuhe mitbringen',
};

const sampleTeam: Team = {
  id: 'bvm-7',
  number: 7,
  name: '1. BV Mülheim 7',
  shortName: 'BVM 7',
  category: 'senioren',
  season: '2026/27',
  division: 'Kreisliga Nord 1',
  scoringFormat: 'nrw-8-21',
  defaultVenueId: 'ludwig-wolker',
  roster: [],
};

const homeTie: Tie = {
  id: '2026-27-bvm-7-m3801',
  season: '2026/27',
  teamId: 'bvm-7',
  category: 'senioren',
  matchday: 9,
  scheduledAt: '2027-01-23T18:00:00+01:00',
  isHome: true,
  homeTeamName: '1. BV Mülheim 7',
  awayTeamName: 'Tbd. Osterfeld 2',
  opponentName: 'Tbd. Osterfeld 2',
  venueId: 'ludwig-wolker',
  status: 'scheduled',
  tieWalkover: null,
  disciplines: [],
  revision: 1,
  updatedAt: '2026-12-20T12:00:00+01:00',
};

const awayCancelledTie: Tie = {
  ...homeTie,
  id: '2026-27-bvm-7-m3809',
  isHome: false,
  scheduledAt: '2027-02-06T18:00:00+01:00',
  homeTeamName: 'BC RW Borbeck 3',
  awayTeamName: '1. BV Mülheim 7',
  opponentName: 'BC RW Borbeck 3',
  status: 'cancelled',
};

describe('RFC 5545 ICS calendar export', () => {
  it('escapes commas, semicolons, backslashes, and newlines per RFC 5545', () => {
    expect(escapeIcsText('A, B; C\\D\nE\r\nF')).toBe('A\\, B\\; C\\\\D\\nE\\nF');
  });

  it('folds lines longer than 75 UTF-8 octets with CRLF continuation space', () => {
    const longLine = `DESCRIPTION:${'Übermäßig langer Spielbericht-Link '.repeat(5)}`;
    const folded = foldIcsLine(longLine);
    expect(folded).toContain('\r\n ');
    const encoder = new TextEncoder();
    for (const part of folded.split('\r\n')) {
      expect(encoder.encode(part).length).toBeLessThanOrEqual(75);
    }
  });

  it('generates valid single-tie ICS with Europe/Berlin timezone, 3h duration, and deep link', () => {
    const ics = buildSingleTieIcs(
      {
        tie: homeTie,
        team: sampleTeam,
        venue: sampleVenue,
        seasonId: '2026-27',
        baseUrl: 'https://liga.1-bv-muelheim.de/',
      },
      new Date('2026-12-27T12:00:00Z'),
    );

    expect(ics.endsWith('\r\n')).toBe(true);
    expect(ics).toContain('BEGIN:VCALENDAR\r\n');
    expect(ics).toContain('BEGIN:VTIMEZONE\r\n');
    expect(ics).toContain('TZID:Europe/Berlin\r\n');
    expect(ics).toContain('DTSTART;TZID=Europe/Berlin:20270123T180000\r\n');
    expect(ics).toContain('DTEND;TZID=Europe/Berlin:20270123T210000\r\n');
    expect(ics).toContain('SUMMARY:[Heim] 1. BV Mülheim 7 vs. Tbd. Osterfeld 2');
    expect(ics).toContain('STATUS:CONFIRMED\r\n');
    expect(ics).toContain('LOCATION:Sporthalle\\, Nord\\, Ludwig-Wolker-Str. 35\\;');
    // Unfold lines before checking deep link URL
    const unfolded = ics.replace(/\r\n /g, '');
    expect(unfolded).toContain(
      'https://liga.1-bv-muelheim.de/#/match/2026-27-bvm-7-m3801?season=2026-27',
    );
    expect(ics).toContain('END:VCALENDAR\r\n');
  });

  it('generates multi-event schedule ICS handling away tags, cancelled status, and invalid dates', () => {
    const invalidDateTie: Tie = {
      ...homeTie,
      id: 'invalid-date-tie',
      scheduledAt: 'not-a-date',
    };
    const ics = buildScheduleIcs({
      ties: [homeTie, awayCancelledTie, invalidDateTie],
      teamsById: new Map([['bvm-7', sampleTeam]]),
      venuesById: new Map([['ludwig-wolker', sampleVenue]]),
      seasonId: '2026-27',
      calendarName: 'BVM Liga 7',
      baseUrl: 'https://diprajkadlag.github.io/bvm-liga/',
      now: new Date('2026-12-27T12:00:00Z'),
    });

    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain(
      'SUMMARY:[Abgesagt] [Auswärts] BC RW Borbeck 3 vs. 1. BV Mülheim 7\r\n',
    );
    expect(ics).toContain('STATUS:CANCELLED\r\n');
    // Only the cancelled match carries the mark
    expect(ics.match(/\[Abgesagt\]/g)).toHaveLength(1);
    expect(ics).toContain('SUMMARY:[Heim] 1. BV Mülheim 7 vs. Tbd. Osterfeld 2\r\n');
    expect(ics).not.toContain('invalid-date-tie');
  });

  it('strips CRLF injection from UID/URL and emits STATUS:TENTATIVE for postponed ties', () => {
    const injectedPostponedTie: Tie = {
      ...homeTie,
      id: 'tie-9\r\nSUMMARY:INJECTED',
      status: 'postponed',
    };
    const ics = buildSingleTieIcs(
      {
        tie: injectedPostponedTie,
        team: sampleTeam,
        venue: sampleVenue,
        seasonId: '2026-27',
        baseUrl: 'https://liga.1-bv-muelheim.de/',
      },
      new Date('2026-12-27T12:00:00Z'),
    );
    expect(ics).not.toContain('\r\nSUMMARY:INJECTED');
    expect(ics).toContain('STATUS:TENTATIVE\r\n');
    expect(ics).toContain('[Verlegt] [Heim]');
  });

  it.each([
    // [case, scheduledAt, start, end]
    ['winter time', '2027-01-16T18:00:00+01:00', '20270116T180000', '20270116T210000'],
    ['summer time', '2026-09-12T18:00:00+02:00', '20260912T180000', '20260912T210000'],
    ['summer time, given in UTC', '2026-09-12T16:00:00Z', '20260912T180000', '20260912T210000'],
    ['first day of winter time', '2026-10-25T11:00:00+01:00', '20261025T110000', '20261025T140000'],
    ['first day of summer time', '2027-03-28T11:00:00+02:00', '20270328T110000', '20270328T140000'],
    ['end on the next day', '2027-01-16T22:30:00+01:00', '20270116T223000', '20270117T013000'],
    ['start at midnight', '2027-01-17T00:00:00+01:00', '20270117T000000', '20270117T030000'],
  ])('writes the wall clock time of Berlin: %s', (_case, scheduledAt, start, end) => {
    const ics = buildSingleTieIcs({
      tie: { ...homeTie, scheduledAt },
      seasonId: '2026-27',
      baseUrl: 'https://liga.1-bv-muelheim.de/',
    });
    expect(ics).toContain(`DTSTART;TZID=Europe/Berlin:${start}\r\n`);
    expect(ics).toContain(`DTEND;TZID=Europe/Berlin:${end}\r\n`);
  });

  it('keeps two matches of one team on one day as two events', () => {
    const ics = buildScheduleIcs({
      ties: [
        { ...homeTie, id: 'tie-morning', scheduledAt: '2027-01-23T11:00:00+01:00' },
        { ...homeTie, id: 'tie-afternoon', scheduledAt: '2027-01-23T15:00:00+01:00' },
      ],
      teamsById: new Map([['bvm-7', sampleTeam]]),
      venuesById: new Map(),
      seasonId: '2026-27',
    });
    expect(ics.match(/^UID:.*$/gm)?.map((line) => line.trim())).toEqual([
      'UID:tie-morning@bvm-liga.de',
      'UID:tie-afternoon@bvm-liga.de',
    ]);
    expect(ics).toContain('DTSTART;TZID=Europe/Berlin:20270123T110000');
    expect(ics).toContain('DTSTART;TZID=Europe/Berlin:20270123T150000');
  });

  it('gives a valid calendar without events for an empty match list', () => {
    const ics = buildScheduleIcs({
      ties: [],
      teamsById: new Map(),
      venuesById: new Map(),
      seasonId: '2026-27',
    });
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics).not.toContain('BEGIN:VEVENT');
  });
});
