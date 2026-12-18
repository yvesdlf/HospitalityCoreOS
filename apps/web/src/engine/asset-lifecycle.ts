// ---------------------------------------------------------------------------
// AST-007 + AST-008: what an asset has cost, and what it is still worth
// ---------------------------------------------------------------------------
// Money is decimal throughout (AGENTS.md 3): a depreciation schedule is read
// by an accountant line by line, and 0.1 + 0.2 in a closing balance is the
// kind of figure that makes them distrust the rest.
//
// Depreciation, two methods, both the ones an accountant will expect:
//   - STRAIGHT_LINE: (cost - residual) / life, the same every year.
//   - DECLINING_BALANCE: a fixed rate of the opening book value each year
//     (default 2 / life, "double declining"). On its own it never reaches the
//     residual value, so it switches to straight line over the remaining
//     years as soon as that gives the larger charge. That is standard
//     practice, and it means the schedule ends on the residual value exactly,
//     as straight line does.
// Years run from the commissioning date, twelve months each. A venue whose
// books run on a financial year will re-cut them; the CSV gives each year's
// dates so that can be done without guessing.
//
// Replace signal, stated as rules a manager can check by hand:
//   - PAST_LIFE: older than the useful life set for it.
//   - REPAIRS_HIGH: repairs in the last twelve months cost at least half of
//     what the asset cost new ("the 50 % rule" in facilities management).
//   - NOT_KNOWN: no purchase cost, so neither can be judged. Silence is not
//     a "keep".
// ---------------------------------------------------------------------------

import Decimal from "decimal.js";

export type DepreciationMethod = "STRAIGHT_LINE" | "DECLINING_BALANCE";

export interface DepreciationInput {
  cost: Decimal.Value;
  residual: Decimal.Value;
  lifeYears: number;
  method: DepreciationMethod;
  /** For DECLINING_BALANCE, a fraction (0.4 = 40 %). Default 2 / life. */
  rate?: number | null;
  /** ISO date the asset went into service. */
  startOn: string;
}

export interface DepreciationYear {
  year: number;
  from: string;
  to: string;
  opening: Decimal;
  charge: Decimal;
  accumulated: Decimal;
  closing: Decimal;
}

export function depreciationProblem(i: Omit<DepreciationInput, "startOn"> & { startOn?: string | null }): string | null {
  const cost = new Decimal(i.cost);
  const residual = new Decimal(i.residual);
  if (!i.startOn) return "no commissioning date";
  if (!(i.lifeYears >= 1) || !Number.isInteger(i.lifeYears)) return "useful life must be a whole number of years, at least 1";
  if (cost.lte(0)) return "no purchase cost";
  if (residual.lt(0) || residual.gte(cost)) return "residual value must be at least 0 and less than the cost";
  if (i.method === "DECLINING_BALANCE" && i.rate != null && !(i.rate > 0 && i.rate < 1)) return "rate must be between 0 and 100 %";
  return null;
}

function addYears(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  // 29 February plus a year is 28 February, not 1 March.
  const last = new Date(Date.UTC(y + n, m, 0)).getUTCDate();
  return `${String(y + n).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

function dayBefore(iso: string): string {
  const t = new Date(`${iso}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() - 1);
  return t.toISOString().slice(0, 10);
}

export function depreciationSchedule(i: DepreciationInput): DepreciationYear[] {
  const problem = depreciationProblem(i);
  if (problem) throw new Error(problem);
  const cost = new Decimal(i.cost);
  const residual = new Decimal(i.residual);
  const rate = new Decimal(i.rate ?? 2 / i.lifeYears);
  const rows: DepreciationYear[] = [];
  let book = cost;
  for (let y = 1; y <= i.lifeYears; y += 1) {
    const remaining = i.lifeYears - y + 1;
    const straight = book.minus(residual).div(remaining);
    let charge = i.method === "STRAIGHT_LINE"
      ? cost.minus(residual).div(i.lifeYears)
      : Decimal.max(book.times(rate), straight);
    if (y === i.lifeYears) charge = book.minus(residual); // the last year lands on the residual exactly
    charge = Decimal.min(charge, book.minus(residual)).toDecimalPlaces(2);
    const closing = book.minus(charge);
    rows.push({
      year: y, from: addYears(i.startOn, y - 1), to: dayBefore(addYears(i.startOn, y)),
      opening: book, charge, accumulated: cost.minus(closing), closing,
    });
    book = closing;
  }
  return rows;
}

/** The book value on a date: the closing value of the last year that has ended. */
export function bookValueOn(rows: DepreciationYear[], cost: Decimal.Value, on: string): Decimal {
  let v = new Decimal(cost);
  for (const r of rows) if (r.to < on) v = r.closing;
  return v;
}

export type ReplaceReason = "PAST_LIFE" | "REPAIRS_HIGH" | "NOT_KNOWN";

export interface LifecycleInput {
  purchaseCost: Decimal.Value | null;
  repairsLast12: Decimal.Value;
  ageYears: number | null;
  lifeYears: number | null;
}

export function replaceSignal(a: LifecycleInput): ReplaceReason[] {
  if (a.purchaseCost == null || new Decimal(a.purchaseCost).lte(0)) return ["NOT_KNOWN"];
  const out: ReplaceReason[] = [];
  if (a.lifeYears != null && a.ageYears != null && a.ageYears >= a.lifeYears) out.push("PAST_LIFE");
  if (new Decimal(a.repairsLast12).gte(new Decimal(a.purchaseCost).div(2))) out.push("REPAIRS_HIGH");
  return out;
}

export const REPLACE_LABEL: Record<ReplaceReason, string> = {
  PAST_LIFE: "Past its useful life",
  REPAIRS_HIGH: "Repairs this year are half its cost new or more",
  NOT_KNOWN: "No purchase cost, cannot judge",
};
