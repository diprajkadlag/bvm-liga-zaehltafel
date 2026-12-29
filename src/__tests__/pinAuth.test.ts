import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  FeedbackEntrySchema,
  SetScoreSchema,
  TeamSchema,
  TeamStandingsSchema,
} from '../domain/schemas';
import {
  CAPTAIN_UNLOCKED_EVENT,
  getStoredCaptainPinToken,
  isCaptainSessionUnlocked,
  isTokenValidForConfig,
  setCaptainSessionUnlocked,
  verifyCaptainPinWithToken,
} from '../services/auth/pinAuth';
import { sanitizeForPdf } from '../services/pdf/matchReportPdf';
import { DEMO_CLUB_CONFIG } from './helpers/leagueFixtures';

/** 10 rounds of PBKDF2 for the PIN 2026, calculated with `pbkdf2Sync` of Node. */
const DEMO_TOKEN =
  '383466c5ec37877db6960d562c0d9b6a08d0ffb5abcac912a09fad7adf7f6074';
/** The old settings file had this value for the PIN 2026. It was token and public hash in one. */
const OLD_PUBLIC_TOKEN =
  'd0e175843f2b4744041a9b70a7969ac4687235e3335a884080a8503190321965';

describe('the captain PIN', () => {
  it('gives the secret token for the right PIN, not the public hash', async () => {
    const token = await verifyCaptainPinWithToken('2026', DEMO_CLUB_CONFIG);
    expect(token).toBe(DEMO_TOKEN);
    expect(token).not.toBe(DEMO_CLUB_CONFIG.pinAuth.defaultPinHash);
  });

  it.each(['2027', '20260', '202', '', '   ', ' - '])(
    'gives nothing for "%s"',
    async (typed) => {
      expect(await verifyCaptainPinWithToken(typed, DEMO_CLUB_CONFIG)).toBeNull();
    },
  );

  it('opens nothing with a settings file of an older version', async () => {
    // A phone can still have this file in its offline storage
    const oldConfig = {
      ...DEMO_CLUB_CONFIG,
      pinAuth: {
        algorithm: 'sha256' as const,
        salt: 'bvm-liga-2026-27',
        defaultPinHash: OLD_PUBLIC_TOKEN,
      },
    };
    expect(await verifyCaptainPinWithToken('2026', oldConfig)).toBeNull();
    expect(isTokenValidForConfig(OLD_PUBLIC_TOKEN, oldConfig)).toBe(false);
  });

  it('accepts only the token: everybody can read the hash', () => {
    const { defaultPinHash } = DEMO_CLUB_CONFIG.pinAuth;
    expect(isTokenValidForConfig(DEMO_TOKEN, DEMO_CLUB_CONFIG)).toBe(true);
    expect(isTokenValidForConfig(defaultPinHash, DEMO_CLUB_CONFIG)).toBe(false);
    expect(isTokenValidForConfig(OLD_PUBLIC_TOKEN, DEMO_CLUB_CONFIG)).toBe(false);
    expect(isTokenValidForConfig('unlocked', DEMO_CLUB_CONFIG)).toBe(false);
  });
});

describe('the captain session on this device', () => {
  const unlocked = vi.fn();
  afterEach(() => {
    window.removeEventListener(CAPTAIN_UNLOCKED_EVENT, unlocked);
    unlocked.mockReset();
  });

  it('ends with the browser tab, or stays when the captain wants it', () => {
    setCaptainSessionUnlocked(true, { rememberDevice: true, pinToken: DEMO_TOKEN });
    sessionStorage.clear(); // A new tab
    expect(getStoredCaptainPinToken()).toBe(DEMO_TOKEN);

    setCaptainSessionUnlocked(true, { pinToken: DEMO_TOKEN });
    expect(getStoredCaptainPinToken()).toBe(DEMO_TOKEN);
    sessionStorage.clear();
    expect(getStoredCaptainPinToken()).toBeNull();
  });

  it.each([true, false])(
    'removes the public token of an older version (unlock: %s)',
    (unlock) => {
      for (const storage of [sessionStorage, localStorage]) {
        storage.setItem('bvm_zaehl_captain_session_v1', OLD_PUBLIC_TOKEN);
        storage.setItem('bvm_zaehl_captain_device_v1', OLD_PUBLIC_TOKEN);
      }
      expect(isCaptainSessionUnlocked()).toBe(false);

      setCaptainSessionUnlocked(unlock, { pinToken: DEMO_TOKEN });
      const stored = [sessionStorage, localStorage].flatMap((storage) =>
        Object.values(storage),
      );
      expect(stored).toEqual(unlock ? [DEMO_TOKEN] : []);
    },
  );

  it('tells the app about the unlock when the token is already stored', () => {
    window.addEventListener(CAPTAIN_UNLOCKED_EVENT, unlocked);
    unlocked.mockImplementation(() => {
      expect(getStoredCaptainPinToken()).toBe(DEMO_TOKEN);
    });
    setCaptainSessionUnlocked(true, { pinToken: DEMO_TOKEN });
    expect(unlocked).toHaveBeenCalledOnce();
    expect(unlocked).toHaveReturned();

    setCaptainSessionUnlocked(false);
    setCaptainSessionUnlocked(true, { pinToken: 'unlocked' });
    setCaptainSessionUnlocked(true);
    expect(unlocked).toHaveBeenCalledOnce();
    expect(isCaptainSessionUnlocked()).toBe(false);
  });
});

describe('schema hardening & PDF transliteration', () => {
  it('rejects javascript: URLs, invalid SetScore, and non-date Feedback createdAt', () => {
    expect(
      TeamSchema.safeParse({
        id: 't1',
        number: 1,
        name: 'Team 1',
        shortName: 'T1',
        category: 'senioren',
        season: '2026/27',
        division: 'Test',
        scoringFormat: 'nrw-8-21',
        defaultVenueId: 'v1',
        roster: [],
        externalUrl: 'javascript:alert(1)',
      }).success,
    ).toBe(false);

    expect(
      TeamStandingsSchema.safeParse({
        teamId: 't1',
        season: '2026/27',
        division: 'Test',
        sourceUrl: 'javascript:alert(1)',
        updatedAt: '2026-12-28T10:00:00Z',
        rows: [],
      }).success,
    ).toBe(false);

    expect(SetScoreSchema.safeParse({ home: 30, away: 0 }).success).toBe(false);
    expect(SetScoreSchema.safeParse({ home: 21, away: 19 }).success).toBe(true);

    expect(
      FeedbackEntrySchema.safeParse({
        id: 'fb-bad',
        authorName: 'Max',
        category: 'bug',
        message: 'Valid feedback message',
        status: 'open',
        createdAt: 'not-a-date',
      }).success,
    ).toBe(false);
  });

  it('transliterates common European diacritics in sanitizeForPdf while keeping German umlauts', () => {
    expect(sanitizeForPdf('Łukasz Şahin Ğül')).toBe('Lukasz Sahin Gül');
    expect(sanitizeForPdf('Müller-Schröder · Straße')).toBe('Müller-Schröder · Straße');
  });
});
