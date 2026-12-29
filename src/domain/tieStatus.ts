import type { Tie } from '../types/domain';

const HOUR_MS = 3_600_000;

/** A match lasts about 3 hours. After this time a missing result is "open". */
const RESULT_EXPECTED_AFTER_HOURS = 4;

/**
 * True for a match that is running, or that is planned and did not start more
 * than one hour ago. Finished, cancelled and long past matches return false.
 */
export function isCurrentOrAhead(tie: Tie, nowMs: number = Date.now()): boolean {
  if (tie.status === 'live') return true;
  if (tie.status !== 'scheduled' && tie.status !== 'postponed') return false;
  return new Date(tie.scheduledAt).getTime() >= nowMs - HOUR_MS;
}

/**
 * True when a match must be over by now but nobody entered a result yet, so
 * the app must not call it "Anstehend" any more.
 */
export function isAwaitingResult(tie: Tie, nowMs: number = Date.now()): boolean {
  return (
    tie.status === 'scheduled' &&
    nowMs - new Date(tie.scheduledAt).getTime() >
      RESULT_EXPECTED_AFTER_HOURS * HOUR_MS
  );
}
