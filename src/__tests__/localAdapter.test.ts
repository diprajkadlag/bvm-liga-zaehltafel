import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  deriveCaptainToken,
  hashCaptainToken,
} from '../services/auth/captainCode';
import {
  hasStoredCaptainPinToken,
  isCaptainSessionUnlocked,
  setCaptainSessionUnlocked,
  verifyCaptainPin,
} from '../services/auth/pinAuth';
import { createDataAdapter } from '../services/data/dataAdapter';
import {
  getFirebaseEnvConfig,
  stripUndefined,
} from '../services/data/firebaseAdapter';
import {
  LocalStorageAdapter,
  TIE_OVERRIDES_STORAGE_KEY,
  mergeTiesWithOverrides,
  readLocalOverrides,
} from '../services/data/localAdapter';
import type { ClubConfig, Tie } from '../types/domain';

const seedTie: Tie = {
  id: '2026-27-bvm-7-md05',
  season: '2026/27',
  teamId: 'bvm-7',
  category: 'senioren',
  matchday: 5,
  scheduledAt: '2027-01-09T18:00:00+01:00',
  isHome: true,
  homeTeamName: '1. BV Mülheim 7',
  awayTeamName: 'Gladbecker FC 2',
  opponentName: 'Gladbecker FC 2',
  venueId: 'westenergie',
  status: 'scheduled',
  tieWalkover: null,
  disciplines: [
    {
      code: '1HD',
      homePlayers: ['', ''],
      awayPlayers: ['', ''],
      sets: [],
      outcome: 'pending',
    },
  ],
  revision: 1,
  updatedAt: '2026-12-15T12:00:00+01:00',
  syncSource: 'seed',
};

describe('LocalStorageAdapter & override resilience', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('gives no unit test the keys of the live database (see setup.ts)', () => {
    expect(getFirebaseEnvConfig()).toBeNull();
  });

  it('falls back to LocalStorageAdapter when Firebase env vars are missing', () => {
    vi.stubEnv('VITE_FIREBASE_API_KEY', '');
    vi.stubEnv('VITE_FIREBASE_PROJECT_ID', '');
    const adapter = createDataAdapter();
    expect(adapter.mode).toBe('local');
  });

  it('preserves 100% of completed, scheduled (empty), and walkover ties across Export -> Import round-trip', async () => {
    const completedTie: Tie = {
      ...seedTie,
      id: 'roundtrip-completed',
      status: 'completed',
      disciplines: [
        {
          code: '1HD',
          homePlayers: ['Max Mustermann', 'Lukas Weber'],
          awayPlayers: ['Tom Schneider', 'Jan Klein'],
          sets: [
            { home: 21, away: 18 },
            { home: 19, away: 21 },
            { home: 21, away: 17 },
          ],
          outcome: 'completed',
        },
      ],
    };
    const scheduledEmptyTie: Tie = {
      ...seedTie,
      id: 'roundtrip-scheduled',
      status: 'scheduled',
      disciplines: [],
    };
    const walkoverTie: Tie = {
      ...seedTie,
      id: 'roundtrip-walkover',
      status: 'completed',
      tieWalkover: 'home_walkover_win',
      disciplines: [],
    };
    const input = [completedTie, scheduledEmptyTie, walkoverTie];

    const adapter = new LocalStorageAdapter();
    const exported = adapter.exportTiesJson(input);
    const { result, ties } = await adapter.importTiesJson(exported, input);

    expect(result.ok).toBe(true);
    expect(result.importedCount).toBe(3);
    expect(result.skippedCount).toBe(0);
    expect(ties).toHaveLength(3);
    expect(ties.find((t) => t.id === 'roundtrip-completed')?.disciplines[0]?.sets).toEqual([
      { home: 21, away: 18 },
      { home: 19, away: 21 },
      { home: 21, away: 17 },
    ]);
    expect(ties.find((t) => t.id === 'roundtrip-scheduled')?.status).toBe('scheduled');
    expect(ties.find((t) => t.id === 'roundtrip-walkover')?.tieWalkover).toBe(
      'home_walkover_win',
    );
  });

  it('hashes and verifies Captain PINs including per-team override hashes and session state', async () => {
    const salt = 'bvm-test-salt';
    const iterations = 10;
    const defaultToken = await deriveCaptainToken('2026', salt, iterations);
    const team7Token = await deriveCaptainToken('7777', salt, iterations);
    const cfg: ClubConfig = {
      clubName: '1. BV Mülheim',
      clubFullName: '1. BV Mülheim e. V.',
      season: '2026/27',
      enableYouthCategory: false,
      privacy: { playerNameMode: 'full' },
      pinAuth: {
        algorithm: 'sha256',
        salt,
        iterations,
        defaultPinHash: hashCaptainToken(defaultToken),
        teamPinHashes: { 'bvm-7': hashCaptainToken(team7Token) },
      },
    };

    expect(await verifyCaptainPin('2026', cfg)).toBe(true);
    expect(await verifyCaptainPin('9999', cfg)).toBe(false);
    expect(await verifyCaptainPin('   ', cfg)).toBe(false);
    expect(await verifyCaptainPin('7777', cfg, 'bvm-7')).toBe(true);
    expect(await verifyCaptainPin('7777', cfg, 'bvm-6')).toBe(false);

    expect(isCaptainSessionUnlocked()).toBe(false);
    // Calling without a valid 64-char SHA-256 token must stay locked (no literal 'unlocked' bypass)
    setCaptainSessionUnlocked(true);
    expect(isCaptainSessionUnlocked()).toBe(false);
    expect(hasStoredCaptainPinToken()).toBe(false);
    setCaptainSessionUnlocked(true, {
      rememberDevice: true,
      pinToken: defaultToken,
    });
    expect(isCaptainSessionUnlocked()).toBe(true);
    expect(hasStoredCaptainPinToken()).toBe(true);
    setCaptainSessionUnlocked(false);
    expect(isCaptainSessionUnlocked()).toBe(false);
    expect(hasStoredCaptainPinToken()).toBe(false);
  });

  it('merges newer localStorage overrides over seed data', () => {
    const override: Tie = {
      ...seedTie,
      status: 'live',
      revision: 3,
      updatedAt: '2027-01-09T18:20:00+01:00',
    };
    const merged = mergeTiesWithOverrides([seedTie], { [override.id]: override });
    expect(merged[0]?.status).toBe('live');
    expect(merged[0]?.revision).toBe(3);
  });

  it('deletes on a reset only the entries of this season and keeps all other data', async () => {
    const adapter = new LocalStorageAdapter();
    await adapter.saveTie(seedTie, '2026-27');
    await adapter.saveTie({ ...seedTie, id: 'old' }, '2025-26');
    const guestKeys = ['md01', 'md02', 'md03'].map(
      (md) => `bvm_zaehl_guest_lineup_2026-27_${md}`,
    );
    for (const key of guestKeys) localStorage.setItem(key, '{}');
    localStorage.setItem('bvm_zaehl_guest_lineup_2025-26_md01', '{}');
    localStorage.setItem('other-app', 'stays');

    const seen: number[] = [];
    adapter.subscribeTies(
      [seedTie],
      (ties) => seen.push(ties[0]!.revision),
      undefined,
      '2026-27',
    );
    await adapter.resetLocalOverrides('2026-27');

    expect(readLocalOverrides('2026-27')).toEqual({});
    expect(guestKeys.map((key) => localStorage.getItem(key))).toEqual([null, null, null]);
    expect(Object.keys(readLocalOverrides('2025-26'))).toEqual(['old']);
    expect(localStorage.getItem('bvm_zaehl_guest_lineup_2025-26_md01')).toBe('{}');
    expect(localStorage.getItem('other-app')).toBe('stays');
    // The open page shows the official version again
    expect(seen).toEqual([2, 1]);
  });

  it('adds a discipline that the match does not have yet', async () => {
    const adapter = new LocalStorageAdapter();
    const { tie } = await adapter.saveDiscipline(seedTie, 'DD', {
      code: 'DD',
      homePlayers: ['Anna Klein', 'Mia Klein'],
      awayPlayers: ['', ''],
      sets: [],
      outcome: 'pending',
    });
    expect(tie.disciplines.map((d) => d.code)).toEqual(['1HD', 'DD']);
    expect(readLocalOverrides()[seedTie.id]?.disciplines).toHaveLength(2);
  });

  it('recovers gracefully from corrupted localStorage JSON', () => {
    localStorage.setItem(TIE_OVERRIDES_STORAGE_KEY, '{not-valid-json');
    expect(readLocalOverrides()).toEqual({});
    // Reading never deletes what is stored
    expect(localStorage.getItem(TIE_OVERRIDES_STORAGE_KEY)).toBe(
      '{not-valid-json',
    );
  });

  it('exports valid JSON and rejects malformed imports via Zod', async () => {
    const adapter = new LocalStorageAdapter();
    const exported = adapter.exportTiesJson([seedTie]);
    const validImport = await adapter.importTiesJson(exported, [seedTie]);
    expect(validImport.result.ok).toBe(true);
    expect(validImport.result.importedCount).toBe(1);

    const invalidSyntax = await adapter.importTiesJson('nope', [seedTie]);
    expect(invalidSyntax.result.ok).toBe(false);

    const invalidSchema = await adapter.importTiesJson(
      JSON.stringify([{ id: '', bad: true }]),
      [seedTie],
    );
    expect(invalidSchema.result.ok).toBe(false);
  });

  it('strips nested undefined keys before Firestore writes', () => {
    const cleaned = stripUndefined({
      id: 't1',
      note: undefined,
      disciplines: [{ code: '1HD', court: undefined, sets: [{ home: 21, away: 14 }] }],
    });
    expect('note' in cleaned).toBe(false);
    expect('court' in cleaned.disciplines[0]!).toBe(false);
    expect(cleaned.disciplines[0]?.sets[0]).toEqual({ home: 21, away: 14 });
  });
});
