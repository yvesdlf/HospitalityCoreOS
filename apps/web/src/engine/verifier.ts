// ---------------------------------------------------------------------------
// The verifier's rule checks (VER-001)
// ---------------------------------------------------------------------------
// Checks that need no model and no connection, run over records already
// saved: food-safety readings and stock counts first, as the spec recommends.
// Each returns flags, which are suggestions for a supervisor. A flag never
// edits or blocks the record (spec: "suggestion only").
//
// What these deliberately do not do:
//   They do not repeat a breach. A reading outside its point's limits is
//   already a breach with a corrective action (0035) and an alert by
//   severity (HAC-006). "Impossible" here means a number no probe in a
//   kitchen produces, which usually means a typo or a reading never taken.
//   They do not name or score a person. A flag is about a record; the
//   inputs carry ids of records, never of who completed them (spec: "no
//   per-person league tables").
//   They do not read free text as instructions. Notes are not inputs.
//
// The inputs of each flag are what the check looked at, in a stable order,
// so the database can hash them (VER-002): the same record failing the same
// check on the same inputs is one flag however often the checks are run.
// ---------------------------------------------------------------------------

/** Stored with every flag as its "model version"; bump it when a rule changes meaning. */
export const RULES_VERSION = "rules-1";

export type CheckKey =
  | "READING_IMPOSSIBLE"
  | "READING_COPIED"
  | "READING_BEFORE_ITS_TIME"
  | "READING_LATE"
  | "COOLING_OUT_OF_ORDER"
  | "COUNT_IMPLAUSIBLE"
  | "COUNT_TWICE";

export interface CheckSetting {
  enabled: boolean;
  /** Each check's one number: what it means is in CHECKS below. */
  threshold: number;
}

export type VerifierSettings = Record<CheckKey, CheckSetting>;

export const CHECKS: Record<CheckKey, { label: string; threshold: string; defaultThreshold: number; about: "HACCP" | "COUNT" }> = {
  READING_IMPOSSIBLE: {
    label: "A temperature no kitchen probe would read",
    threshold: "Highest believable reading, °C (the lowest is -40 °C, a blast freezer)",
    defaultThreshold: 150, about: "HACCP",
  },
  READING_COPIED: {
    label: "The same readings as another record of the same check, moments apart",
    threshold: "Minutes apart",
    defaultThreshold: 2, about: "HACCP",
  },
  READING_BEFORE_ITS_TIME: {
    label: "Completed before the day it covers had begun",
    threshold: "Minutes of leeway",
    defaultThreshold: 0, about: "HACCP",
  },
  READING_LATE: {
    label: "Completed long after it was due",
    threshold: "Minutes after the due time",
    defaultThreshold: 120, about: "HACCP",
  },
  COOLING_OUT_OF_ORDER: {
    label: "A cooling curve that warms up, or whose times run backwards",
    threshold: "Degrees of rise tolerated between readings",
    defaultThreshold: 1, about: "HACCP",
  },
  COUNT_IMPLAUSIBLE: {
    label: "A count many times more, or less, than the stock expected",
    threshold: "Times off the expected quantity",
    defaultThreshold: 10, about: "COUNT",
  },
  COUNT_TWICE: {
    label: "The same product counted twice in one place, with different answers",
    threshold: "Minutes apart",
    defaultThreshold: 60, about: "COUNT",
  },
};

export const CHECK_KEYS = Object.keys(CHECKS) as CheckKey[];

/** Every check off: VER-007's legal review comes before a venue turns any on. */
export function defaultSettings(): VerifierSettings {
  return Object.fromEntries(CHECK_KEYS.map((k) => [k, { enabled: false, threshold: CHECKS[k].defaultThreshold }])) as VerifierSettings;
}

export interface Flag {
  check: CheckKey;
  recordTable: "haccp_records" | "cooling_logs" | "stocktake_lines";
  recordId: string;
  /** Plain words for the supervisor. Never a person's name. */
  detail: string;
  inputs: Record<string, unknown>;
}

// ── inputs ──────────────────────────────────────────────────────────────────

export interface HaccpReading {
  recordId: string;
  formId: string;
  coversDate: string;           // YYYY-MM-DD, the venue's day
  shift: string | null;
  completedAt: string;          // ISO instant
  dueAt: string | null;         // from the task it answered, if any
  /** Field label → value, as the form stored it. */
  values: Record<string, unknown>;
  /** Labels of the form's temperature fields. */
  temperatureFields: string[];
}

export interface CoolingCurve {
  recordId: string;
  readings: { at: string; c: number }[];
}

/**
 * A counted line of a stocktake (0091). Not a COUNT stock movement: those
 * hold the correction a count made (counted minus expected), which is
 * negative on any ordinary shortfall and says nothing about the count.
 */
export interface CountEntry {
  lineId: string;
  productId: string;
  locationId: string | null;
  /** What was on the shelf, as counted. Never null here: an uncounted line is not a count. */
  counted: number;
  /** What the stock said there should be when the count opened. */
  expected: number | null;
  countedAt: string;
}

// ── helpers ─────────────────────────────────────────────────────────────────

const minutes = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 60_000;

/** A temperature as a number, or null when the field holds anything else. Blank is not zero. */
export function readingOf(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string" || v.trim() === "") return null;
  const n = Number(v.trim().replace(",", ".").replace(/\s*°?\s*C$/i, ""));
  return Number.isFinite(n) ? n : null;
}

/** Keys sorted all the way down, so equal inputs serialise, and hash, the same. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value as object).sort()
      .map((k) => `${JSON.stringify(k)}:${canonical((value as Record<string, unknown>)[k])}`).join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

// ── the checks ──────────────────────────────────────────────────────────────

function readingImpossible(rs: HaccpReading[], s: CheckSetting): Flag[] {
  const high = s.threshold;
  // A blast freezer reaches about -40 °C; nothing in a kitchen is colder.
  const low = -40;
  const out: Flag[] = [];
  for (const r of rs) {
    for (const field of r.temperatureFields) {
      const c = readingOf(r.values[field]);
      if (c === null || (c <= high && c >= low)) continue;
      out.push({
        check: "READING_IMPOSSIBLE", recordTable: "haccp_records", recordId: r.recordId,
        detail: `${field} reads ${c} °C, outside what a kitchen probe reads (${low} to ${high} °C). Possibly a typo or a reading not taken.`,
        inputs: { field, c, low, high },
      });
    }
  }
  return out;
}

function readingCopied(rs: HaccpReading[], s: CheckSetting): Flag[] {
  const out: Flag[] = [];
  const sorted = [...rs].sort((a, b) => Date.parse(a.completedAt) - Date.parse(b.completedAt));
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      const a = sorted[i], b = sorted[j];
      if (minutes(a.completedAt, b.completedAt) > s.threshold) break;
      if (a.formId !== b.formId || a.coversDate !== b.coversDate || a.shift !== b.shift) continue;
      // Only readings count: two "Yes" answers to "Store locked" are not suspicious.
      const temps = a.temperatureFields.filter((f) => readingOf(a.values[f]) !== null);
      if (temps.length === 0) continue;
      if (temps.every((f) => readingOf(a.values[f]) === readingOf(b.values[f]))) {
        out.push({
          check: "READING_COPIED", recordTable: "haccp_records", recordId: b.recordId,
          detail: `Every reading matches another record of the same check, completed ${Math.round(minutes(a.completedAt, b.completedAt))} min earlier. Possibly entered twice, or copied rather than taken.`,
          inputs: { earlier: a.recordId, readings: Object.fromEntries(temps.map((f) => [f, readingOf(b.values[f])])) },
        });
      }
    }
  }
  return out;
}

function readingBeforeItsTime(rs: HaccpReading[], s: CheckSetting): Flag[] {
  // The venue's day as UTC midnight is the earliest it can begin anywhere
  // west of UTC+14; a reading before that is before the day in any zone.
  return rs.filter((r) => Date.parse(r.completedAt) < Date.parse(`${r.coversDate}T00:00:00Z`) - 14 * 3_600_000 - s.threshold * 60_000)
    .map((r) => ({
      check: "READING_BEFORE_ITS_TIME" as const, recordTable: "haccp_records" as const, recordId: r.recordId,
      detail: `Completed at ${r.completedAt}, before ${r.coversDate}, the day it is a record of.`,
      inputs: { coversDate: r.coversDate, completedAt: r.completedAt },
    }));
}

function readingLate(rs: HaccpReading[], s: CheckSetting): Flag[] {
  return rs.filter((r) => r.dueAt && Date.parse(r.completedAt) - Date.parse(r.dueAt) > s.threshold * 60_000)
    .map((r) => ({
      check: "READING_LATE" as const, recordTable: "haccp_records" as const, recordId: r.recordId,
      detail: `Completed ${Math.round((Date.parse(r.completedAt) - Date.parse(r.dueAt!)) / 60_000)} min after it was due. A late reading may have been written from memory.`,
      inputs: { dueAt: r.dueAt, completedAt: r.completedAt },
    }));
}

function coolingOutOfOrder(curves: CoolingCurve[], s: CheckSetting): Flag[] {
  const out: Flag[] = [];
  for (const cv of curves) {
    for (let i = 1; i < cv.readings.length; i++) {
      const prev = cv.readings[i - 1], cur = cv.readings[i];
      const backwards = Date.parse(cur.at) <= Date.parse(prev.at);
      const rose = cur.c - prev.c > s.threshold;
      if (!backwards && !rose) continue;
      out.push({
        check: "COOLING_OUT_OF_ORDER", recordTable: "cooling_logs", recordId: cv.recordId,
        detail: backwards
          ? `Reading ${i + 1} is timed at or before reading ${i}. Times on a cooling curve only go forward.`
          : `Reading ${i + 1} is ${cur.c} °C, warmer than ${prev.c} °C before it. Food that is cooling does not warm up; a probe in the wrong place or a wrong entry does.`,
        inputs: { at: i, prev, cur },
      });
      break; // one flag per curve: the first thing wrong is the thing to look at
    }
  }
  return out;
}

/*
 * A count ten times the expected, or a tenth of it, is far more often a unit
 * typed wrong (grams for kilograms, cases for bottles) than stock that moved.
 * Below one unit expected there is no meaningful ratio, so nothing is said.
 * A count below zero is refused by the table itself (stocktake_lines_counted).
 */
function countImplausible(cs: CountEntry[], s: CheckSetting): Flag[] {
  const k = s.threshold;
  return cs.filter((c) => c.expected !== null && c.expected >= 1 && k > 1
      && (c.counted > c.expected * k || c.counted * k < c.expected))
    .map((c) => ({
      check: "COUNT_IMPLAUSIBLE" as const, recordTable: "stocktake_lines" as const, recordId: c.lineId,
      detail: `Counted ${c.counted} where ${c.expected} was expected. More than ${k} times off is usually a unit typed wrong.`,
      inputs: { productId: c.productId, counted: c.counted, expected: c.expected, times: k },
    }));
}

function countTwice(cs: CountEntry[], s: CheckSetting): Flag[] {
  const out: Flag[] = [];
  const sorted = [...cs].sort((a, b) => Date.parse(a.countedAt) - Date.parse(b.countedAt));
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      const a = sorted[i], b = sorted[j];
      if (minutes(a.countedAt, b.countedAt) > s.threshold) break;
      if (a.productId !== b.productId || a.locationId !== b.locationId || a.counted === b.counted) continue;
      out.push({
        check: "COUNT_TWICE", recordTable: "stocktake_lines", recordId: b.lineId,
        detail: `Counted ${b.counted} here, ${Math.round(minutes(a.countedAt, b.countedAt))} min after a count of ${a.counted} in the same place. One of them is wrong, or stock moved between them.`,
        inputs: { earlier: a.lineId, earlierCounted: a.counted, counted: b.counted },
      });
    }
  }
  return out;
}

/** Runs every enabled check. A check that is off returns nothing, not a muted flag. */
export function runChecks(
  input: { readings?: HaccpReading[]; curves?: CoolingCurve[]; counts?: CountEntry[] },
  settings: VerifierSettings,
): Flag[] {
  const rs = input.readings ?? [], cv = input.curves ?? [], cs = input.counts ?? [];
  const on = (k: CheckKey) => settings[k]?.enabled === true;
  return [
    ...(on("READING_IMPOSSIBLE") ? readingImpossible(rs, settings.READING_IMPOSSIBLE) : []),
    ...(on("READING_COPIED") ? readingCopied(rs, settings.READING_COPIED) : []),
    ...(on("READING_BEFORE_ITS_TIME") ? readingBeforeItsTime(rs, settings.READING_BEFORE_ITS_TIME) : []),
    ...(on("READING_LATE") ? readingLate(rs, settings.READING_LATE) : []),
    ...(on("COOLING_OUT_OF_ORDER") ? coolingOutOfOrder(cv, settings.COOLING_OUT_OF_ORDER) : []),
    ...(on("COUNT_IMPLAUSIBLE") ? countImplausible(cs, settings.COUNT_IMPLAUSIBLE) : []),
    ...(on("COUNT_TWICE") ? countTwice(cs, settings.COUNT_TWICE) : []),
  ];
}
