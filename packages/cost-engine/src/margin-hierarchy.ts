// ---------------------------------------------------------------------------
// Which security margin applies to a recipe (CST-005)
// ---------------------------------------------------------------------------
// A security margin is the buffer added to a recipe's cost for what the
// lines do not capture: seasoning, a little over-portioning, price drift
// between deliveries. It may be set for the whole organisation, for a
// category, or for one recipe, and the most specific one set wins:
// recipe over category over organisation.
//
// "Set" is the operative word. A recipe with a margin of 0 has said "no
// buffer on this one", and that beats a category's 5. A recipe with no margin
// has said nothing, and falls through. Treating the blank as a zero would
// quietly take the buffer off every recipe nobody had touched, which is the
// same mistake a count sheet makes when it reads "not counted" as "none".
// ---------------------------------------------------------------------------

import { Decimal } from "decimal.js";

export type MarginLevel = "recipe" | "category" | "organisation" | "none";

export interface MarginSources {
  recipe?: Decimal.Value | null;
  category?: Decimal.Value | null;
  organisation?: Decimal.Value | null;
}

export interface ResolvedMargin {
  percent: Decimal;
  /** Where it came from, so a screen can say "5 % (from Desserts)". */
  level: MarginLevel;
}

/** A margin above this is a typo for a price, not a buffer. */
export const MAX_SECURITY_MARGIN_PERCENT = 100;

function given(v: Decimal.Value | null | undefined): Decimal | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "string" && v.trim() === "") return null;
  let d: Decimal;
  try {
    d = new Decimal(v);
  } catch {
    throw new RangeError(`a security margin must be a number, not "${String(v)}"`);
  }
  if (!d.isFinite() || d.isNegative() || d.gt(MAX_SECURITY_MARGIN_PERCENT)) {
    // Refused rather than clamped: a margin silently turned into another
    // number is a cost nobody chose.
    throw new RangeError(`a security margin must be between 0 and ${MAX_SECURITY_MARGIN_PERCENT} %, not ${d.toString()}`);
  }
  return d;
}

export function resolveSecurityMargin(sources: MarginSources): ResolvedMargin {
  const order: Array<[Exclude<MarginLevel, "none">, Decimal.Value | null | undefined]> = [
    ["recipe", sources.recipe],
    ["category", sources.category],
    ["organisation", sources.organisation],
  ];
  for (const [level, value] of order) {
    const d = given(value);
    if (d !== null) return { percent: d, level };
  }
  return { percent: new Decimal(0), level: "none" };
}
