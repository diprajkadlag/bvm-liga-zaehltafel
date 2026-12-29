import { describe, expect, it } from 'vitest';
import {
  formatGermanDate,
  formatGermanShortDate,
  formatGermanTime,
  formatGermanTimestamp,
  formatGermanTimestampWithSeconds,
  formatIsoDateForFilename,
  formatReportDateTime,
  getBerlinDateKey,
  getBerlinMonthKey,
  getCountdownParts,
  isMatchTodayBerlin,
} from '../domain/timezone';

describe('German date of a match', () => {
  it('uses the day in Berlin, in summer and in winter time', () => {
    // 22:30 UTC in August is 00:30 of the next day, in December it is 23:30
    expect(getBerlinDateKey('2026-08-31T22:30:00Z')).toBe('2026-09-01');
    expect(getBerlinDateKey('2026-12-31T22:30:00Z')).toBe('2026-12-31');
    expect(getBerlinDateKey('2026-12-31T23:30:00Z')).toBe('2027-01-01');
    expect(getBerlinMonthKey('2026-08-31T22:30:00Z')).toBe('2026-09');
    expect(getBerlinMonthKey('2026-12-31T23:30:00Z')).toBe('2027-01');
  });

  it('puts a match at midnight on the day that begins', () => {
    const midnight = '2027-01-17T00:00:00+01:00';
    expect(getBerlinDateKey(midnight)).toBe('2027-01-17');
    expect(formatGermanTime(midnight)).toBe('00:00 Uhr');
    expect(formatGermanDate(midnight)).toBe('So., 17.01.2027');
    expect(formatReportDateTime(midnight)).toBe('So 17.01.2027 00:00');
    expect(getBerlinDateKey('2027-01-16T23:59:59+01:00')).toBe('2027-01-16');
  });

  it('knows today by the clock in Berlin', () => {
    const match = '2027-01-17T00:15:00+01:00';
    expect(isMatchTodayBerlin(match, new Date('2027-01-16T22:59:00Z'))).toBe(
      false,
    );
    expect(isMatchTodayBerlin(match, new Date('2027-01-16T23:01:00Z'))).toBe(
      true,
    );
    expect(isMatchTodayBerlin('bald', new Date('2027-01-16T23:01:00Z'))).toBe(
      false,
    );
  });

  it('shows the time of the hall on the two days when the clock changes', () => {
    // 28 March 2027 and 25 October 2026
    expect(formatGermanTime('2027-03-28T11:00:00+02:00')).toBe('11:00 Uhr');
    expect(formatGermanTime('2027-03-28T01:30:00+01:00')).toBe('01:30 Uhr');
    expect(formatGermanTime('2026-10-25T11:00:00+01:00')).toBe('11:00 Uhr');
    expect(formatGermanShortDate('2026-10-25T11:00:00+01:00')).toBe(
      'So., 25.10.',
    );
    // The same UTC time is one hour later on the clock in summer
    expect(formatGermanTime('2026-10-24T09:00:00Z')).toBe('11:00 Uhr');
    expect(formatGermanTime('2026-10-26T09:00:00Z')).toBe('10:00 Uhr');
    expect(formatGermanTimestamp('2026-10-26T09:00:00Z')).toBe(
      '26.10.2026, 10:00 Uhr',
    );
  });

  it('shows the moment of a signature to the second, also right after midnight', () => {
    expect(formatGermanTimestampWithSeconds('2026-12-19T18:41:37Z')).toBe(
      '19.12.2026, 19:41:37',
    );
    expect(formatGermanTimestampWithSeconds('2027-06-19T17:41:37Z')).toBe(
      '19.06.2027, 19:41:37',
    );
    expect(
      formatGermanTimestampWithSeconds(new Date('2026-12-19T23:00:05Z')),
    ).toBe('20.12.2026, 00:00:05');
  });

  it('does not crash with a broken date', () => {
    expect(getBerlinDateKey('bald')).toBe('');
    expect(formatGermanDate('bald')).toBe('bald');
    expect(formatGermanTime('bald')).toBe('');
    expect(formatGermanTimestamp('bald')).toBe('');
    expect(formatGermanTimestampWithSeconds('bald')).toBe('');
    expect(formatReportDateTime('bald')).toBe('');
    expect(formatIsoDateForFilename('bald')).toBe('datum');
  });
});

describe('Countdown to the next match', () => {
  it('counts real hours over the change to summer time', () => {
    // From 18:00 to 18:00 of the next day the night has one hour less
    expect(
      getCountdownParts(
        '2027-03-28T18:00:00+02:00',
        new Date('2027-03-27T18:00:00+01:00'),
      ),
    ).toEqual({ days: 0, hours: 23, minutes: 0, seconds: 0, isPast: false });
  });

  it('counts real hours over the change to winter time', () => {
    expect(
      getCountdownParts(
        '2026-10-25T18:00:00+01:00',
        new Date('2026-10-24T18:00:00+02:00'),
      ),
    ).toEqual({ days: 1, hours: 1, minutes: 0, seconds: 0, isPast: false });
  });

  it('is over at the start of the match and with a broken date', () => {
    const over = { days: 0, hours: 0, minutes: 0, seconds: 0, isPast: true };
    const start = '2027-01-16T17:00:00+01:00';
    expect(getCountdownParts(start, new Date(start))).toEqual(over);
    expect(getCountdownParts('bald', new Date(start))).toEqual(over);
    expect(getCountdownParts(start, new Date('2027-01-16T15:59:59Z'))).toEqual({
      ...over,
      seconds: 1,
      isPast: false,
    });
  });
});
