// ---------------------------------------------------------------------------
// Which par applies: by place and by day of the week (INV-004, 0214)
// ---------------------------------------------------------------------------
// The same rule as the database's par_for(), so the screen and the database
// cannot disagree. The most specific wins:
//   this place and weekday > this place > this weekday > the product's own.
// Weekdays are ISO: Monday 1 .. Sunday 7.
// ---------------------------------------------------------------------------

export interface ParRule {
  id: string;
  productId: string;
  locationId: string | null;
  weekday: number | null;
  parLevel: number;
  reorderPoint: number | null;
}

export type ParSource = "PLACE_AND_DAY" | "PLACE" | "DAY" | "PRODUCT";

export interface ResolvedPar {
  parLevel: number | null;
  reorderPoint: number | null;
  source: ParSource;
}

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

/** ISO weekday of a calendar date (YYYY-MM-DD), read as a date, not an instant. */
export function isoWeekday(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  const js = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
  return js === 0 ? 7 : js;
}

export function resolvePar(
  product: { id: string; parLevel?: number | null; reorderPoint?: number | null },
  rules: ParRule[],
  at: { locationId: string | null; weekday: number },
): ResolvedPar {
  let best: { rank: number; rule: ParRule } | null = null;
  for (const r of rules) {
    if (r.productId !== product.id) continue;
    if (r.locationId !== null && r.locationId !== at.locationId) continue;
    if (r.weekday !== null && r.weekday !== at.weekday) continue;
    const rank = r.locationId !== null && r.weekday !== null ? 1 : r.locationId !== null ? 2 : 3;
    if (!best || rank < best.rank) best = { rank, rule: r };
  }
  if (best) {
    return {
      parLevel: best.rule.parLevel,
      reorderPoint: best.rule.reorderPoint,
      source: best.rank === 1 ? "PLACE_AND_DAY" : best.rank === 2 ? "PLACE" : "DAY",
    };
  }
  return { parLevel: product.parLevel ?? null, reorderPoint: product.reorderPoint ?? null, source: "PRODUCT" };
}

/**
 * The catalogue with each product's par as it stands at a place on a day.
 * Products no rule touches come back as they were, the same object.
 */
export function withParFor<P extends { id: string; parLevel?: number | null; reorderPoint?: number | null }>(
  products: P[],
  rules: ParRule[],
  at: { locationId: string | null; weekday: number },
): P[] {
  if (rules.length === 0) return products;
  const touched = new Set(rules.map((r) => r.productId));
  return products.map((p) => {
    if (!touched.has(p.id)) return p;
    const r = resolvePar(p, rules, at);
    return r.source === "PRODUCT" ? p : { ...p, parLevel: r.parLevel, reorderPoint: r.reorderPoint };
  });
}
