import { describe, expect, it } from 'vitest';
import { formatPlayerName, formatPlayerPair } from '../domain/privacy';

describe('Privacy player name formatting', () => {
  it('returns full names in full mode', () => {
    expect(formatPlayerName('Lukas Weber', 'full')).toBe('Lukas Weber');
    expect(formatPlayerPair(['Jürgen Klein', 'Sarah Weiß'], 'full')).toBe(
      'Jürgen Klein / Sarah Weiß',
    );
  });

  it('abbreviates first name in firstNameInitial mode including umlauts and hyphens', () => {
    expect(formatPlayerName('Lukas Weber', 'firstNameInitial')).toBe(
      'L. Weber',
    );
    expect(formatPlayerName('Jan-Niklas Meyer', 'firstNameInitial')).toBe(
      'J. Meyer',
    );
    expect(formatPlayerName('Ümit Özdemir', 'firstNameInitial')).toBe(
      'Ü. Özdemir',
    );
    expect(formatPlayerName('Müller', 'firstNameInitial')).toBe('Müller');
  });

  it('handles empty or whitespace names cleanly', () => {
    expect(formatPlayerName('', 'full')).toBe('Offen');
    expect(formatPlayerName('   ', 'firstNameInitial')).toBe('Offen');
    expect(formatPlayerPair(['', ''], 'full')).toBe('Offen');
  });
});
