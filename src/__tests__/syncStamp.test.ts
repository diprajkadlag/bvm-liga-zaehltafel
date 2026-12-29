import { describe, expect, it } from 'vitest';
import {
  formatGermanSyncStamp,
  getLatestSyncTimestamp,
} from '../domain/timezone';

describe('footer sync freshness helpers', () => {
  it('formats ISO timestamps into compact German Europe/Berlin sync labels', () => {
    // 2026-12-28 11:03 UTC == 12:03 MEZ (UTC+1)
    expect(formatGermanSyncStamp('2026-12-28T11:03:11.454Z')).toBe(
      'Mo., 28.12., 12:03',
    );
    expect(formatGermanSyncStamp('invalid-date')).toBe('');
  });

  it('selects the newest valid updatedAt timestamp across multiple collections', () => {
    const latest = getLatestSyncTimestamp([
      [{ updatedAt: '2026-12-27T18:00:00Z' }, { updatedAt: 'not-a-date' }],
      [{}],
      [
        { updatedAt: '2026-12-28T11:03:11.454Z' },
        { updatedAt: '2026-12-28T06:25:18.702Z' },
      ],
    ]);
    expect(latest).toBe('2026-12-28T11:03:11.454Z');
    expect(getLatestSyncTimestamp([[{}], []])).toBeNull();
  });
});
