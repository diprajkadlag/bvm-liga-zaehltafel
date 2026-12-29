import { createHash, pbkdf2Sync, webcrypto } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pbkdf2Sha256Hex, sha256Hex } from '../utils/sha256';

/** Test values of the standard FIPS 180-4 (NIST). */
const NIST_SHA256: [message: string, hash: string][] = [
  ['', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
  ['abc', 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'],
  [
    'abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq',
    '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
  ],
  [
    'abcdefghbcdefghicdefghijdefghijkefghijklfghijklmghijklmnhijklmnoijklmnopjklmnopqklmnopqrlmnopqrsmnopqrstnopqrstu',
    'cf5b16a778af8380036ce59e7b0492370b249b11e8f07a51afac45037afee9d1',
  ],
  [
    'a'.repeat(1_000_000),
    'cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0',
  ],
];

/** PBKDF2 with HMAC-SHA-256, the first 32 bytes of each test value of RFC 7914, section 11. */
const RFC_7914: [password: string, salt: string, rounds: number, key: string][] =
  [
    [
      'passwd',
      'salt',
      1,
      '55ac046e56e3089fec1691c22544b605f94185216dde0465e68b9d57c20dacbc',
    ],
    [
      'Password',
      'NaCl',
      80_000,
      '4ddcd8f60b98be21830cee5ef22701f9641a4418d04c0414aeff08876b34ab56',
    ],
  ];

const nodePbkdf2 = (password: string, salt: string, rounds: number) =>
  pbkdf2Sync(password, salt, rounds, 32, 'sha256').toString('hex');

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('sha256Hex', () => {
  it.each(NIST_SHA256)('gives the NIST value for "%.20s"', (message, hash) => {
    expect(sha256Hex(message)).toBe(hash);
  });

  it('pads every message length around one and two blocks correctly', () => {
    for (let length = 50; length <= 130; length++) {
      const message = 'x'.repeat(length);
      const expected = createHash('sha256').update(message).digest('hex');
      expect(sha256Hex(message), `${length} bytes`).toBe(expected);
    }
  });

  it('counts umlauts and emojis as UTF-8 bytes', () => {
    const message = '1. BV Mülheim · Größe ß 🏸';
    expect(sha256Hex(message)).toBe(
      createHash('sha256').update(message, 'utf8').digest('hex'),
    );
  });
});

describe.each([
  { address: 'https (the browser calculates)', hasWebCrypto: true },
  { address: 'plain http (our own code calculates)', hasWebCrypto: false },
])('pbkdf2Sha256Hex on $address', ({ hasWebCrypto }) => {
  /** A page on a plain http address has `crypto`, but no `crypto.subtle`. */
  const openPage = () => {
    const deriveBits = vi.fn(webcrypto.subtle.deriveBits.bind(webcrypto.subtle));
    const importKey = webcrypto.subtle.importKey.bind(webcrypto.subtle);
    vi.stubGlobal(
      'crypto',
      hasWebCrypto ? { subtle: { importKey, deriveBits } } : {},
    );
    return deriveBits;
  };

  it.each(RFC_7914)(
    'gives the value of RFC 7914 for "%s", "%s", %i rounds',
    async (password, salt, rounds, key) => {
      const deriveBits = openPage();
      expect(await pbkdf2Sha256Hex(password, salt, rounds)).toBe(key);
      // Without this line both runs could silently use the same code
      expect(deriveBits).toHaveBeenCalledTimes(hasWebCrypto ? 1 : 0);
    },
  );

  it('agrees with Node for long and for German inputs', async () => {
    openPage();
    const cases: [password: string, salt: string, rounds: number][] = [
      ['2026', 'bvm-liga-2026-27', 10],
      ['Mülheim-Größe', 'Straße', 3],
      ['k'.repeat(64), 's', 2], // The key fills one block
      ['k'.repeat(65), 's', 2], // A longer key is hashed first
      ['p', 's'.repeat(51), 2], // Salt and counter need one more block
      ['p', 's'.repeat(52), 2],
      ['p', 's'.repeat(200), 1],
    ];
    for (const [password, salt, rounds] of cases) {
      expect(
        await pbkdf2Sha256Hex(password, salt, rounds),
        `${password.length} and ${salt.length} characters`,
      ).toBe(nodePbkdf2(password, salt, rounds));
    }
  });
});

it('the slow version lets the page draw between the rounds', async () => {
  vi.stubGlobal('crypto', {});
  let pageWasFree = false;
  setTimeout(() => {
    pageWasFree = true;
  });
  await pbkdf2Sha256Hex('2026', 'salt', 25_000);
  expect(pageWasFree).toBe(true);
});
