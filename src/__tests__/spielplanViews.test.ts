import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { clubConfig } from '../config/clubConfig';
import {
  extractClubName,
  getClubCrestSpec,
  getKnownOpponentClubNames,
  isBvmClub,
} from '../config/clubCrests';
import {
  JUGEND_TEAM_COLORS,
  SENIOR_TEAM_COLORS,
  getTeamColor,
} from '../config/teamColors';
import {
  buildMonthGrid,
  findNextMatchDateKey,
  formatGermanMonthLabel,
  getBerlinDateKey,
  getBerlinYearMonth,
  groupTiesByBerlinDate,
  pickInitialCalendarMonth,
  shiftYearMonth,
} from '../domain/calendarGrid';
import {
  getTeamChipLabel,
  sortTeamsCanonical,
  type Team,
  type Tie,
} from '../types/domain';

function makeTie(id: string, scheduledAt: string, status: Tie['status'] = 'scheduled'): Tie {
  return {
    id,
    season: '2026/27',
    teamId: 'bvm-7',
    category: 'senioren',
    matchday: 1,
    scheduledAt,
    isHome: true,
    homeTeamName: '1. BV Mülheim 7',
    awayTeamName: 'Tbd. Osterfeld 2',
    opponentName: 'Tbd. Osterfeld 2',
    venueId: 'ludwig-wolker',
    status,
    tieWalkover: null,
    disciplines: [],
    revision: 1,
    updatedAt: scheduledAt,
  };
}

describe('Unique team color palette (teamColors.ts)', () => {
  it('assigns 7 distinct Senior colors and 8 distinct Jugend colors', () => {
    const seniorHexes = new Set(SENIOR_TEAM_COLORS.map((c) => c.accentHex));
    const jugendHexes = new Set(JUGEND_TEAM_COLORS.map((c) => c.accentHex));
    expect(seniorHexes.size).toBe(7);
    expect(jugendHexes.size).toBe(8);

    // Every senior team 1–7 maps deterministically by ID or team object
    for (let n = 1; n <= 7; n++) {
      expect(getTeamColor(`bvm-${n}`).id).toBe(`bvm-${n}`);
      expect(
        getTeamColor({ id: `bvm-${n}`, category: 'senioren', number: n }).accentHex,
      ).toBe(SENIOR_TEAM_COLORS[n - 1]!.accentHex);
    }

    // Youth teams receive the separate Jugend palette (wrapping cleanly past 8)
    expect(getTeamColor('jugend-u15-1', 'jugend', 1).id).toBe('jugend-1');
    expect(getTeamColor('jugend-u19-9', 'jugend', 9).id).toBe('jugend-1');
    expect(getTeamColor('bvm-j2').id).toBe('jugend-2');
    expect(getTeamColor('bvm-s1').id).toBe('jugend-1');
    expect(getTeamColor('bvm-m3').id).toBe('jugend-3');
    expect(getTeamColor(undefined).id).toBe('bvm-1');

    // Club-wide Vereinsrot mode returns unified BVM Crimson for every team
    expect(getTeamColor('bvm-7', 'senioren', 7, 'club').accentHex).toBe('#930404');
    expect(getTeamColor('jugend-1', 'jugend', 1, 'club').accentHex).toBe('#930404');
    expect(clubConfig.useOpponentOfficialLogos).toBe(true);
  });
});

describe('Club crest specifications (clubCrests.ts)', () => {
  it('extracts club names, detects BVM teams, and provides unique specs for all 35 NRW clubs', () => {
    expect(extractClubName('1. BV Mülheim 7')).toBe('1. BV Mülheim');
    expect(extractClubName('1. BV Mülheim J1')).toBe('1. BV Mülheim');
    expect(extractClubName('Tbd. Osterfeld M1')).toBe('Tbd. Osterfeld');
    expect(extractClubName('VfL Gladbeck 1921 S1')).toBe('VfL Gladbeck 1921');
    expect(extractClubName('Tbd. Osterfeld 2')).toBe('Tbd. Osterfeld');
    expect(extractClubName('DJK Adler Oberhausen II')).toBe(
      'DJK Adler Oberhausen',
    );
    expect(isBvmClub('1. BV Mülheim 3')).toBe(true);
    expect(isBvmClub('1. BV Mülheim J1')).toBe(true);
    expect(isBvmClub('VfB GW Mülheim 6')).toBe(false);

    const mockTeamList = [
      { id: 'bvm-j1', category: 'jugend', number: 1, badgeCode: 'J1', shortName: 'BVM J1' },
      { id: 'bvm-1', category: 'senioren', number: 1, badgeCode: '1', shortName: 'BVM 1' },
      { id: 'bvm-m2', category: 'jugend', number: 5, badgeCode: 'M2', shortName: 'BVM M2' },
    ] as Team[];
    expect(sortTeamsCanonical(mockTeamList).map((t) => t.id)).toEqual([
      'bvm-1',
      'bvm-j1',
      'bvm-m2',
    ]);
    expect(getTeamChipLabel(mockTeamList[1]!)).toBe('BVM 1');
    expect(getTeamChipLabel(mockTeamList[0]!)).toBe('J1');
    expect(getTeamChipLabel(mockTeamList[2]!)).toBe('M2');

    const bvm = getClubCrestSpec('1. BV Mülheim 7');
    expect(bvm.localLogoPath).toBe('club-logo.png');
    expect(bvm.slug).toBe('1-bv-muelheim');

    const known = getKnownOpponentClubNames();
    expect(known.length).toBeGreaterThanOrEqual(35);
    for (const club of known) {
      const spec = getClubCrestSpec(`${club} 2`);
      expect(spec.monogram.length).toBeGreaterThanOrEqual(2);
      expect(spec.primary).toMatch(/^#[0-9A-F]{6}$/i);
      expect(spec.clubName).toBe(club);
    }

    // Case-insensitive match
    expect(getClubCrestSpec('tbd. osterfeld 3').monogram).toBe('TO');

    // Deterministic fallback for future unknown clubs
    const unknownA = getClubCrestSpec('SC Beispielstadt 1');
    const unknownB = getClubCrestSpec('SC Beispielstadt 2');
    expect(unknownA.primary).toBe(unknownB.primary);
    expect(unknownA.monogram).toBe('SB');
    expect(getClubCrestSpec('Testclub').monogram).toBe('TE');
  });

  it('points every configured localLogoPath to a real non-empty file in public/ and renders light/dark badges', () => {
    const known = getKnownOpponentClubNames();
    const withLocalLogo = known.filter(
      (club) => Boolean(getClubCrestSpec(`${club} 1`).localLogoPath),
    );
    expect(withLocalLogo.length).toBe(34);

    for (const club of withLocalLogo) {
      const spec = getClubCrestSpec(`${club} 1`);
      const filePath = path.resolve(
        process.cwd(),
        'public',
        spec.localLogoPath!,
      );
      expect(fs.existsSync(filePath), `Missing logo file for ${club}`).toBe(
        true,
      );
      expect(fs.statSync(filePath).size).toBeGreaterThan(500);
    }

    // Club without a distinct standalone crest stays on the heraldic SVG fallback
    expect(getClubCrestSpec('OSC BG Essen-Werden 4').localLogoPath).toBeUndefined();
  });
});

describe('Calendar grid helpers (calendarGrid.ts)', () => {
  it('builds Monday-first German month grids and shifts months cleanly', () => {
    // January 2027 starts on Friday (index 4 in Mon-first grid) -> 4 + 31 = 35 cells
    const jan27 = buildMonthGrid(2027, 1);
    expect(jan27).toHaveLength(35);
    expect(jan27[0]?.dateKey).toBe('2026-12-28');
    expect(jan27[0]?.inCurrentMonth).toBe(false);
    expect(jan27[4]?.dateKey).toBe('2027-01-01');
    expect(jan27[4]?.inCurrentMonth).toBe(true);
    expect(jan27[5]?.isWeekend).toBe(true);
    expect(jan27[6]?.isWeekend).toBe(true);

    // October 2026 starts on Thursday (index 3) -> 3 + 31 = 34 (35 cells)
    // May 2026 starts on Friday (index 4) -> 35 cells; August 2026 starts on Saturday (index 5) -> 5 + 31 = 36 -> 42 cells
    const aug26 = buildMonthGrid(2026, 8);
    expect(aug26).toHaveLength(42);

    expect(shiftYearMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftYearMonth(2027, 1, -1)).toEqual({ year: 2026, month: 12 });
    expect(formatGermanMonthLabel(2027, 1)).toBe('Januar 2027');
  });

  it('groups ties by Europe/Berlin date and picks the right initial month', () => {
    const t1 = makeTie('late', '2027-01-16T18:00:00+01:00', 'scheduled');
    const t2 = makeTie('early', '2027-01-16T15:00:00+01:00', 'scheduled');
    const tPast = makeTie('past', '2026-12-19T17:00:00+01:00', 'completed');

    expect(getBerlinDateKey('2027-01-16T23:30:00Z')).toBe('2027-01-17');
    expect(getBerlinYearMonth('2026-12-19T17:00:00+01:00')).toEqual({
      year: 2026,
      month: 12,
    });

    const grouped = groupTiesByBerlinDate([t1, t2, tPast]);
    expect(grouped.get('2027-01-16')?.map((t) => t.id)).toEqual([
      'early',
      'late',
    ]);

    expect(
      pickInitialCalendarMonth([tPast, t1, t2], '2026-12-27T19:00:00Z'),
    ).toEqual({ year: 2027, month: 1 });
    expect(
      pickInitialCalendarMonth([tPast], '2026-12-27T19:00:00Z'),
    ).toEqual({ year: 2026, month: 12 });
    expect(pickInitialCalendarMonth([], '2027-03-10T10:00:00Z')).toEqual({
      year: 2027,
      month: 3,
    });
  });
});

describe('Next matchday in the calendar', () => {
  const NOW = '2026-12-28T12:00:00+01:00';
  const JANUARY = makeTie('jan', '2027-01-16T17:00:00+01:00');
  const FEBRUARY = makeTie('feb', '2027-02-20T17:00:00+01:00');

  it('is the earliest day that is still to come, in any order of the list', () => {
    expect(findNextMatchDateKey([FEBRUARY, JANUARY], NOW)).toBe('2027-01-16');
    expect(pickInitialCalendarMonth([FEBRUARY, JANUARY], NOW)).toEqual({
      year: 2027,
      month: 1,
    });
  });

  it('is never a cancelled or finished match', () => {
    const ties = [
      makeTie('off', '2026-12-30T17:00:00+01:00', 'cancelled'),
      makeTie('done', '2026-12-29T17:00:00+01:00', 'completed'),
      FEBRUARY,
    ];
    expect(findNextMatchDateKey(ties, NOW)).toBe('2027-02-20');
    expect(findNextMatchDateKey(ties.slice(0, 2), NOW)).toBeNull();
  });

  it('is never an old match that still waits for its result', () => {
    const forgotten = makeTie('old', '2026-09-12T18:00:00+02:00');
    expect(findNextMatchDateKey([forgotten, FEBRUARY], NOW)).toBe('2027-02-20');
    expect(pickInitialCalendarMonth([forgotten, FEBRUARY], NOW)).toEqual({
      year: 2027,
      month: 2,
    });
  });

  it('is today until midnight, also when the match already started', () => {
    const today = makeTie('today', '2027-01-16T11:00:00+01:00', 'live');
    const evening = '2027-01-16T23:59:00+01:00';
    expect(findNextMatchDateKey([today, FEBRUARY], evening)).toBe('2027-01-16');
    expect(
      findNextMatchDateKey([today, FEBRUARY], '2027-01-17T00:01:00+01:00'),
    ).toBe('2027-02-20');
  });

  it('finds a moved match and a match at midnight', () => {
    const moved = makeTie('moved', '2027-01-10T00:00:00+01:00', 'postponed');
    expect(findNextMatchDateKey([JANUARY, moved], NOW)).toBe('2027-01-10');
    expect(groupTiesByBerlinDate([moved]).has('2027-01-10')).toBe(true);
  });

  it('opens the last month of a finished season, in any order of the list', () => {
    const last = makeTie('last', '2026-03-28T17:00:00+01:00', 'completed');
    const first = makeTie('first', '2025-09-13T17:00:00+02:00', 'completed');
    expect(pickInitialCalendarMonth([last, first], NOW)).toEqual({
      year: 2026,
      month: 3,
    });
    expect(findNextMatchDateKey([], NOW)).toBeNull();
  });

  it.each([
    [2026, 10],
    [2027, 3],
    [2027, 2],
    [2028, 2],
  ])('has each day of %i-%i once, also when the clock changes', (year, month) => {
    const grid = buildMonthGrid(year, month);
    const keys = grid.map((c) => c.dateKey);
    expect(new Set(keys).size).toBe(keys.length);
    expect([...keys].sort()).toEqual(keys);
    const days = grid.filter((c) => c.inCurrentMonth).map((c) => c.dayOfMonth);
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    expect(days).toEqual(Array.from({ length: lastDay }, (_, i) => i + 1));
  });
});
