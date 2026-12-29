import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ClubConfigSchema } from '../domain/schemas';
import {
  CAPTAIN_TOKEN_ROUNDS,
  deriveCaptainToken,
  hashCaptainToken,
  normalizeCaptainCode,
} from '../services/auth/captainCode';
import {
  isTokenValidForConfig,
  verifyCaptainPinWithToken,
} from '../services/auth/pinAuth';

const readFile = (relPath: string) =>
  fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
const readConfig = (relPath: string) =>
  ClubConfigSchema.parse(JSON.parse(readFile(relPath)));

describe('normalizeCaptainCode', () => {
  it.each([
    ['capital letters and a hyphen', 'HK7W-93MP', 'hk7w93mp'],
    ['a space instead of the hyphen', 'hk7w 93mp', 'hk7w93mp'],
    ['the space of the phone keyboard after a word', 'hk7w93mp ', 'hk7w93mp'],
    ['a line break and a tab of a copied message', '\thk7w\n93mp\r\n', 'hk7w93mp'],
    ['a protected space', 'hk7w\u00a093mp', 'hk7w93mp'],
    ['the long dashes of the phone keyboard', 'hk7w–93—mp', 'hk7w93mp'],
    ['a protected hyphen', 'hk7w\u201193mp', 'hk7w93mp'],
    ['wide digits of an Asian keyboard', '２０２６', '2026'],
    ['an umlaut that is stored as two characters', 'mu\u0308lheim', 'mülheim'],
  ])('ignores %s', (_, typed, plain) => {
    expect(normalizeCaptainCode(typed)).toBe(plain);
  });

  it('keeps every other character, so two different codes stay different', () => {
    expect(normalizeCaptainCode('a_b.c!d')).toBe('a_b.c!d');
    expect(normalizeCaptainCode('straße')).not.toBe(
      normalizeCaptainCode('strasse'),
    );
    expect(normalizeCaptainCode(' - – ')).toBe('');
  });

  it('gives the same token for each way to type one code', async () => {
    const tokens = await Promise.all(
      ['HK7W-93MP', 'hk7w 93mp', ' hk7w93mp'].map((typed) =>
        deriveCaptainToken(typed, 'salt', 10),
      ),
    );
    expect(new Set(tokens).size).toBe(1);
    expect(tokens[0]).not.toBe(await deriveCaptainToken('hk7w93mq', 'salt', 10));
  });
});

describe('the settings file and the database rules of this repository', () => {
  const config = readConfig('public/data/club-config.json');
  const { defaultPinHash, iterations, salt, teamPinHashes } = config.pinAuth;

  it.skipIf(!fs.existsSync('firestore.rules'))('hold the same hash, so the PIN of the app also opens the database', () => {
    const line = /return \[((?:'[a-f0-9]{64}'(?:, )?)+)\];/.exec(
      readFile('firestore.rules'),
    )?.[1];
    const inRules = line?.match(/[a-f0-9]{64}/g);
    const inSettings = [defaultPinHash, ...Object.values(teamPinHashes ?? {})];
    expect([...(inRules ?? [])].sort()).toEqual([...new Set(inSettings)].sort());
  });

  it('use all rounds, so each guess of a PIN is slow', () => {
    expect(CAPTAIN_TOKEN_ROUNDS).toBeGreaterThanOrEqual(600_000);
    expect(iterations).toBe(CAPTAIN_TOKEN_ROUNDS);
  });

  it('do not open anything with the public hash itself', () => {
    expect(isTokenValidForConfig(defaultPinHash, config)).toBe(false);
  });

  // The script writes a random salt. After that only the captains know the PIN,
  // and the release must not wait for this test.
  it.runIf(salt === 'bvm-liga-2026-27')(
    'open with the demo PIN 2026 and all rounds',
    async () => {
      const token = await verifyCaptainPinWithToken('2026', config);
      expect(hashCaptainToken(token ?? '')).toBe(defaultPinHash);
      expect(await verifyCaptainPinWithToken('2027', config)).toBeNull();
    },
  );
});

it('the frozen settings of the browser tests keep the demo PIN 2026', async () => {
  const config = readConfig('tests/e2e/data/club-config.json');
  expect(await verifyCaptainPinWithToken('2026', config)).not.toBeNull();
});
