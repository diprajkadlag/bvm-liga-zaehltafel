import { describe, expect, it } from 'vitest';
import {
  buildGuestLineupUrl,
  buildPublicLiveMatchUrl,
  buildWhatsAppShareUrl,
  collectEnteredOpponentNames,
  countPlayerNominations,
  generateGuestLineupToken,
  mergeGuestLineupIntoDisciplines,
} from '../domain/guestLineup';
import type { DisciplineMatch, GuestLineup } from '../types/domain';

const baseDisciplines: DisciplineMatch[] = [
  {
    code: '1HD',
    homePlayers: ['BVM Eins', 'BVM Zwei'],
    awayPlayers: ['', ''],
    sets: [{ home: 21, away: 15 }],
    outcome: 'live',
    updatedAt: '2027-01-23T18:00:00Z',
  },
  {
    code: '1HE',
    homePlayers: ['BVM Eins'],
    awayPlayers: ['Captain Override'],
    sets: [],
    outcome: 'pending',
    updatedAt: '2027-01-23T19:00:00Z',
  },
];

describe('guestLineup pure domain engine', () => {
  it('generates clean 12-char alphanumeric tokens', () => {
    const t1 = generateGuestLineupToken();
    const t2 = generateGuestLineupToken();
    expect(t1).toMatch(/^[A-Za-z0-9]{12}$/);
    expect(t2).toMatch(/^[A-Za-z0-9]{12}$/);
    expect(t1).not.toBe(t2);
  });

  it('builds public live-match URLs strictly without guestLineup token and builds guest/WhatsApp URLs', () => {
    const publicUrl = buildPublicLiveMatchUrl(
      'tie-1',
      '2026-27',
      'https://liga.1-bv-muelheim.de/#/match/tie-1?guestLineup=secret123456',
    );
    expect(publicUrl).toBe(
      'https://liga.1-bv-muelheim.de/#/match/tie-1?season=2026-27',
    );
    expect(publicUrl).not.toContain('guestLineup');

    const guestUrl = buildGuestLineupUrl(
      'tie-1',
      '2026-27',
      'Abc123Def456',
      'https://liga.1-bv-muelheim.de/',
    );
    expect(guestUrl).toBe(
      'https://liga.1-bv-muelheim.de/#/match/tie-1?season=2026-27&guestLineup=Abc123Def456',
    );

    const wa = buildWhatsAppShareUrl('Hallo Gegner!');
    expect(wa).toBe('https://wa.me/?text=Hallo%20Gegner!');
  });

  it('merges opponent names only without touching scores or BVM players, respecting newer captain edits', () => {
    const guest: GuestLineup = {
      tieId: 'tie-1',
      season: '2026/27',
      guestToken: 'Abc123Def456',
      lineup: {
        '1HD': ['Gast Eins', 'Gast Zwei'],
        '1HE': ['Older Guest'],
      },
      submittedBy: 'Gast Kapitän',
      updatedAt: '2027-01-23T18:10:00Z',
    };

    const { disciplines, opponentSlotsFromGuest } =
      mergeGuestLineupIntoDisciplines(baseDisciplines, guest, true);

    expect(opponentSlotsFromGuest.has('1HD')).toBe(true);
    expect(opponentSlotsFromGuest.has('1HE')).toBe(false);

    const hd1 = disciplines.find((d) => d.code === '1HD')!;
    expect(hd1.homePlayers).toEqual(['BVM Eins', 'BVM Zwei']);
    expect(hd1.awayPlayers).toEqual(['Gast Eins', 'Gast Zwei']);
    expect(hd1.sets).toEqual([{ home: 21, away: 15 }]);
    expect(hd1.outcome).toBe('live');

    // Captain's newer direct edit wins over older guest submission
    const he1 = disciplines.find((d) => d.code === '1HE')!;
    expect(he1.awayPlayers).toEqual(['Captain Override']);

    // Away tie flips merge target to homePlayers
    const awayRes = mergeGuestLineupIntoDisciplines(
      [
        {
          code: '1HD',
          homePlayers: ['', ''],
          awayPlayers: ['BVM Eins', 'BVM Zwei'],
          sets: [],
          outcome: 'pending',
        },
      ],
      guest,
      false,
    );
    expect(awayRes.disciplines[0]?.homePlayers).toEqual([
      'Gast Eins',
      'Gast Zwei',
    ]);
    expect(awayRes.disciplines[0]?.awayPlayers).toEqual([
      'BVM Eins',
      'BVM Zwei',
    ]);
  });

  it('counts BVM nominations and collects unique opponent names across disciplines', () => {
    const counts = countPlayerNominations(baseDisciplines, true);
    expect(counts.get('BVM Eins')).toBe(2);
    expect(counts.get('BVM Zwei')).toBe(1);

    const opps = collectEnteredOpponentNames(baseDisciplines, true);
    expect(opps).toEqual(['Captain Override']);

    const { disciplines: untouched, opponentSlotsFromGuest } =
      mergeGuestLineupIntoDisciplines(baseDisciplines, null, true);
    expect(untouched).toEqual(baseDisciplines);
    expect(opponentSlotsFromGuest.size).toBe(0);
  });

  it('never resurrects an older guest lineup after captain clears opponent slots to blank', () => {
    const olderGuest: GuestLineup = {
      tieId: 'tie-1',
      season: '2026/27',
      guestToken: 'Abc123Def456',
      lineup: {
        '1HD': ['Test A', 'Test B'],
      },
      submittedBy: 'Guest',
      updatedAt: '2027-01-23T18:10:00.000Z',
    };

    const homeCleared: DisciplineMatch[] = [
      {
        code: '1HD',
        homePlayers: ['BVM Eins', 'BVM Zwei'],
        awayPlayers: ['', ''],
        sets: [],
        outcome: 'pending',
        updatedAt: '2027-01-23T18:15:00.000Z',
      },
    ];
    const homeRes = mergeGuestLineupIntoDisciplines(
      homeCleared,
      olderGuest,
      true,
    );
    expect(homeRes.opponentSlotsFromGuest.size).toBe(0);
    expect(homeRes.disciplines[0]?.awayPlayers).toEqual(['', '']);

    const awayCleared: DisciplineMatch[] = [
      {
        code: '1HD',
        homePlayers: ['', ''],
        awayPlayers: ['BVM Eins', 'BVM Zwei'],
        sets: [],
        outcome: 'pending',
        updatedAt: '2027-01-23T18:15:00.000Z',
      },
    ];
    const awayRes = mergeGuestLineupIntoDisciplines(
      awayCleared,
      olderGuest,
      false,
    );
    expect(awayRes.opponentSlotsFromGuest.size).toBe(0);
    expect(awayRes.disciplines[0]?.homePlayers).toEqual(['', '']);

    // Untouched seed discipline (no updatedAt) still accepts the guest lineup
    const seedBlank: DisciplineMatch[] = [
      {
        code: '1HD',
        homePlayers: ['BVM Eins', 'BVM Zwei'],
        awayPlayers: ['', ''],
        sets: [],
        outcome: 'pending',
      },
    ];
    const seedRes = mergeGuestLineupIntoDisciplines(
      seedBlank,
      olderGuest,
      true,
    );
    expect(seedRes.opponentSlotsFromGuest.has('1HD')).toBe(true);
    expect(seedRes.disciplines[0]?.awayPlayers).toEqual(['Test A', 'Test B']);
  });

  it('ignores guest lineup overrides on completed or cancelled ties', () => {
    const newerGuest: GuestLineup = {
      tieId: 'tie-1',
      season: '2026/27',
      guestToken: 'Abc123Def456',
      lineup: { '1HE': ['Guest Overwrite'] },
      updatedAt: '2027-01-25T20:00:00.000Z',
    };
    const completedRes = mergeGuestLineupIntoDisciplines(
      baseDisciplines,
      newerGuest,
      true,
      'completed',
    );
    expect(completedRes.opponentSlotsFromGuest.size).toBe(0);
    expect(completedRes.disciplines[1]?.awayPlayers).toEqual([
      'Captain Override',
    ]);

    const cancelledRes = mergeGuestLineupIntoDisciplines(
      baseDisciplines,
      newerGuest,
      true,
      'cancelled',
    );
    expect(cancelledRes.opponentSlotsFromGuest.size).toBe(0);
  });
});
