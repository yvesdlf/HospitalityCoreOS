// ---------------------------------------------------------------------------
// Public holidays: importing a list, and what a holiday does to a leave count
// ---------------------------------------------------------------------------
// No calendar is built in. Which days a venue observes depends on where it
// is, and some of them move each year with the moon (Nyepi, Eid). A
// built-in list would be confidently wrong somewhere. So the venue imports
// the list its authority publishes, and the import previews first (rule 10).
//
// A holiday the venue closes for is not taken from anybody's leave: nobody
// works that day. A holiday it trades through is, because the person would
// otherwise have been on the rota. DECISIONS 2026-12-18.
// ---------------------------------------------------------------------------

import { parseCsv } from "@/lib/csv";

export interface HolidayRow { holidayOn: string; name: string; closed: boolean }
export interface HolidayPlan {
  add: (HolidayRow & { line: number })[];
  already: (HolidayRow & { line: number })[];
  rejected: { line: number; reason: string }[];
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
// A month of 13 makes an Invalid Date, whose toISOString throws rather than
// answering; the first draft took the whole import down on such a line.
const isRealDate = (s: string) => {
  if (!ISO.test(s)) return false;
  const t = Date.parse(`${s}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
};
const YES = new Set(["yes", "y", "true", "1", "closed"]);
const NO = new Set(["", "no", "n", "false", "0", "open"]);

/**
 * date,name[,closed]. A header row is recognised and skipped. A blank closed
 * column means open, since that is the case where nothing changes.
 */
export function planHolidayImport(text: string, existing: { holidayOn: string; name: string }[]): HolidayPlan {
  const rows = parseCsv(text);
  const have = new Set(existing.map((h) => `${h.holidayOn}|${h.name.trim().toLowerCase()}`));
  const seen = new Set<string>();
  const plan: HolidayPlan = { add: [], already: [], rejected: [] };
  rows.forEach((cells, i) => {
    const line = i + 1;
    const [date = "", name = "", closedRaw = ""] = cells.map((c) => c.trim());
    if (cells.every((c) => c.trim() === "")) return;
    if (i === 0 && /date/i.test(date) && !isRealDate(date)) return;
    if (!isRealDate(date)) { plan.rejected.push({ line, reason: `"${date}" is not a date (YYYY-MM-DD)` }); return; }
    if (!name) { plan.rejected.push({ line, reason: "no name" }); return; }
    const c = closedRaw.toLowerCase();
    if (!YES.has(c) && !NO.has(c)) { plan.rejected.push({ line, reason: `closed is "${closedRaw}"; use yes or no` }); return; }
    const row = { holidayOn: date, name, closed: YES.has(c), line };
    const key = `${date}|${name.toLowerCase()}`;
    if (seen.has(key)) { plan.rejected.push({ line, reason: "repeats an earlier line" }); return; }
    seen.add(key);
    (have.has(key) ? plan.already : plan.add).push(row);
  });
  return plan;
}

/** Whole days from start to end inclusive, less the days the venue is closed for a holiday. */
export function leaveDaysBetween(startsOn: string, endsOn: string, holidays: { holidayOn: string; closed: boolean }[]) {
  if (!isRealDate(startsOn) || !isRealDate(endsOn) || endsOn < startsOn) return { days: 0, closedHolidays: [] as string[], tradingHolidays: [] as string[] };
  const span = Math.round((Date.parse(`${endsOn}T00:00:00Z`) - Date.parse(`${startsOn}T00:00:00Z`)) / 86_400_000) + 1;
  const inRange = holidays.filter((h) => h.holidayOn >= startsOn && h.holidayOn <= endsOn);
  const closedDays = [...new Set(inRange.filter((h) => h.closed).map((h) => h.holidayOn))];
  const tradingDays = [...new Set(inRange.filter((h) => !h.closed).map((h) => h.holidayOn))].filter((d) => !closedDays.includes(d));
  return { days: span - closedDays.length, closedHolidays: closedDays, tradingHolidays: tradingDays };
}
