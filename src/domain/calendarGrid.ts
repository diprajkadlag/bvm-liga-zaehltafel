import type { Tie } from '../types/domain';
import { getBerlinDateKey } from './timezone';

export { getBerlinDateKey };

export interface CalendarCell {
  dateKey: string;
  year: number;
  month: number; // 1-12
  dayOfMonth: number;
  inCurrentMonth: boolean;
  isWeekend: boolean;
}

const DE_MONTH_FMT = new Intl.DateTimeFormat('de-DE', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

export function getBerlinYearMonth(iso: string): {
  year: number;
  month: number;
} {
  const key = getBerlinDateKey(iso);
  const [y, m] = key.split('-').map(Number);
  return {
    year: Number.isFinite(y) ? y! : new Date().getUTCFullYear(),
    month: Number.isFinite(m) ? m! : new Date().getUTCMonth() + 1,
  };
}

export function groupTiesByBerlinDate(ties: Tie[]): Map<string, Tie[]> {
  const map = new Map<string, Tie[]>();
  for (const tie of ties) {
    const key = getBerlinDateKey(tie.scheduledAt);
    const list = map.get(key);
    if (list) list.push(tie);
    else map.set(key, [tie]);
  }
  for (const list of map.values()) {
    list.sort(
      (a, b) =>
        new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime(),
    );
  }
  return map;
}

export function formatGermanMonthLabel(year: number, month: number): string {
  const dt = new Date(Date.UTC(year, month - 1, 1));
  return DE_MONTH_FMT.format(dt);
}

export function shiftYearMonth(
  year: number,
  month: number,
  deltaMonths: number,
): { year: number; month: number } {
  const dt = new Date(Date.UTC(year, month - 1 + deltaMonths, 1));
  return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() + 1 };
}

/**
 * Builds a Monday-first German calendar grid (always full weeks: 35 or 42 cells).
 */
export function buildMonthGrid(year: number, month: number): CalendarCell[] {
  const firstOfMonth = new Date(Date.UTC(year, month - 1, 1));
  const jsWeekday = firstOfMonth.getUTCDay(); // 0=Sun..6=Sat
  const leadingDays = (jsWeekday + 6) % 7; // 0=Mon..6=Sun

  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const totalCells = leadingDays + daysInMonth > 35 ? 42 : 35;

  const startUtc = new Date(Date.UTC(year, month - 1, 1 - leadingDays));
  const cells: CalendarCell[] = [];

  for (let i = 0; i < totalCells; i++) {
    const d = new Date(startUtc.getTime());
    d.setUTCDate(startUtc.getUTCDate() + i);
    const cy = d.getUTCFullYear();
    const cm = d.getUTCMonth() + 1;
    const cd = d.getUTCDate();
    const dow = d.getUTCDay();
    const dateKey = `${cy}-${String(cm).padStart(2, '0')}-${String(cd).padStart(2, '0')}`;
    cells.push({
      dateKey,
      year: cy,
      month: cm,
      dayOfMonth: cd,
      inCurrentMonth: cy === year && cm === month,
      isWeekend: dow === 0 || dow === 6,
    });
  }

  return cells;
}

/**
 * Returns the Berlin date (`YYYY-MM-DD`) of the next matchday: the earliest day
 * from today on with a match that is planned, moved or live. Returns null when
 * the season has no such day.
 */
export function findNextMatchDateKey(
  ties: Tie[],
  nowIso: string = new Date().toISOString(),
): string | null {
  const todayKey = getBerlinDateKey(nowIso);
  let nextKey: string | null = null;
  for (const tie of ties) {
    if (
      tie.status !== 'scheduled' &&
      tie.status !== 'live' &&
      tie.status !== 'postponed'
    ) {
      continue;
    }
    const key = getBerlinDateKey(tie.scheduledAt);
    if (key < todayKey) continue;
    if (nextKey === null || key < nextKey) nextKey = key;
  }
  return nextKey;
}

/**
 * Picks the most useful initial calendar month:
 * 1. Month of the next matchday (see `findNextMatchDateKey`)
 * 2. Else month of the latest tie (for archived / completed seasons)
 * 3. Else current Europe/Berlin month
 */
export function pickInitialCalendarMonth(
  ties: Tie[],
  nowIso: string = new Date().toISOString(),
): { year: number; month: number } {
  if (ties.length === 0) {
    return getBerlinYearMonth(nowIso);
  }

  const nextKey = findNextMatchDateKey(ties, nowIso);
  if (nextKey) {
    return getBerlinYearMonth(`${nextKey}T12:00:00Z`);
  }

  const last = ties.reduce((latest, tie) =>
    new Date(tie.scheduledAt).getTime() > new Date(latest.scheduledAt).getTime()
      ? tie
      : latest,
  );
  return getBerlinYearMonth(last.scheduledAt);
}
