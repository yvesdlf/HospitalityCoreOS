// ---------------------------------------------------------------------------
// LOG-008: this day against the same weekday in earlier weeks
// ---------------------------------------------------------------------------
// A Monday is compared with Mondays, because a Monday against a Saturday
// says only that the week has a shape. The baseline is the average of the
// earlier same weekdays that have a figure; a week with no log, or with the
// figure unknown, is left out and counted, never averaged in as nothing
// (AGENTS.md §10: a blank is not a zero). Amounts are decimal (§3).
// ---------------------------------------------------------------------------

import Decimal from "decimal.js";

export interface LogDayFigures {
  onDate: string;
  covers: string | null;
  netSales: string | null;
}

export interface CompareLine {
  /** The figure on the day itself; null when unknown or not shown. */
  today: string | null;
  /** Average of the earlier same weekdays that had the figure. */
  average: string | null;
  /** Today minus the average, as a percentage of the average. */
  changePercent: string | null;
  /** How many of the earlier weeks the average is made of. */
  weeksCounted: number;
  /** Earlier weeks with no log or no figure for this measure. */
  weeksMissing: number;
}

export function addDaysIso(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** The same weekday in each of the `weeks` weeks before `onDate`, newest first. */
export function sameWeekdaysBefore(onDate: string, weeks: number): string[] {
  return Array.from({ length: weeks }, (_, i) => addDaysIso(onDate, -7 * (i + 1)));
}

function line(rows: Map<string, LogDayFigures>, onDate: string, earlier: string[], pick: (r: LogDayFigures) => string | null, places: number): CompareLine {
  const todayRaw = rows.get(onDate);
  const today = todayRaw ? pick(todayRaw) : null;
  const known = earlier.map((d) => rows.get(d)).map((r) => (r ? pick(r) : null)).filter((v): v is string => v !== null);
  const average = known.length === 0 ? null
    : known.reduce((a, v) => a.plus(v), new Decimal(0)).dividedBy(known.length);
  const changePercent = today === null || average === null || average.isZero() ? null
    : new Decimal(today).minus(average).dividedBy(average).times(100).toFixed(1);
  return {
    today: today === null ? null : new Decimal(today).toFixed(places),
    average: average === null ? null : average.toFixed(places),
    changePercent,
    weeksCounted: known.length,
    weeksMissing: earlier.length - known.length,
  };
}

export function compareSameWeekday(onDate: string, history: LogDayFigures[], weeks = 4): { covers: CompareLine; netSales: CompareLine; dates: string[] } {
  const rows = new Map(history.map((r) => [r.onDate, r]));
  const dates = sameWeekdaysBefore(onDate, weeks);
  return {
    dates,
    covers: line(rows, onDate, dates, (r) => r.covers, 0),
    netSales: line(rows, onDate, dates, (r) => r.netSales, 2),
  };
}

/** The 6×7 grid of a month view, Monday first, as ISO dates; null outside the month. */
export function monthGrid(year: number, month: number): (string | null)[][] {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7;
  const cells: (string | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: days }, (_, i) => new Date(Date.UTC(year, month - 1, i + 1)).toISOString().slice(0, 10)),
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}
