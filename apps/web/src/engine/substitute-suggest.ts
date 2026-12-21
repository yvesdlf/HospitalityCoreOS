// ---------------------------------------------------------------------------
// AI-006: what could stand in for this ingredient, and what it would change
// ---------------------------------------------------------------------------
// Candidates come only from the venue's own catalogue: a substitute that is
// not stocked has no price, and suggesting it would make the dish look
// cheaper than anything the kitchen can actually buy.
//
// A candidate is shown with three consequences, each from the catalogue's own
// figures and none guessed:
//   - cost: grossQty × the candidate's gross price, in decimal (AGENTS §3).
//     Only a candidate measured in the line's unit is costed; another unit is
//     shown as not comparable rather than converted with an assumed density;
//   - energy: kcal for the line's weight, where both products have nutrition
//     and the line converts to grams. Otherwise "unknown", never 0;
//   - allergens: those the candidate would add or remove. An added allergen
//     is a legal statement on the dish (1169/2011) and is shown first.
//
// The AI may propose names (substitutionIdeasRequest); they are matched
// against the catalogue here and an unmatched one is reported as not stocked.
// ---------------------------------------------------------------------------

import Decimal from "decimal.js";
import type { Product } from "@ccos/shared";
import { allergenNames } from "@/lib/allergens";
import { nettGrams } from "./nutrition-engine";

export interface SuggestLine { productId: string; nettQty: number; nettUnit: string; refPercent: number }

export interface Suggestion {
  product: Product;
  /** Cost change for this line; null when the units differ. */
  costDelta: string | null;
  /** kcal change for this line; null when either side has no figure. */
  kcalDelta: number | null;
  allergensAdded: string[];
  allergensRemoved: string[];
  why: string[];
}

const words = (s: string) => new Set(s.toLowerCase().split(/[^a-z0-9\u00c0-\u024f]+/).filter((w) => w.length > 2));
function overlap(a: string, b: string): number {
  const A = words(a); const B = words(b);
  let n = 0; for (const w of A) if (B.has(w)) n++;
  return n;
}
const hasNutrition = (p: Product) => !!p.nutrition && Object.values(p.nutrition).some((v) => Number(v) > 0);

function lineCost(line: SuggestLine, refPercent: number, price: string): Decimal {
  const keep = new Decimal(100).minus(refPercent);
  if (keep.lte(0)) return new Decimal(0);
  return new Decimal(line.nettQty).div(keep.div(100)).mul(new Decimal(price || 0));
}
function kcal(line: SuggestLine, p: Product): number | null {
  if (!hasNutrition(p)) return null;
  const g = nettGrams(line);
  return g === null ? null : (g / 100) * Number(p.nutrition.kcal);
}

export function impactOf(line: SuggestLine, current: Product, candidate: Product): Omit<Suggestion, "product" | "why"> {
  const sameUnit = candidate.yield_.nettUnit.toLowerCase() === line.nettUnit.toLowerCase();
  const costDelta = sameUnit
    ? lineCost(line, candidate.yield_.refPercent, candidate.cost.grossPricePerUnit)
        .minus(lineCost(line, line.refPercent, current.cost.grossPricePerUnit)).toFixed(2)
    : null;
  const a = kcal(line, current); const b = kcal(line, candidate);
  const now = new Set(allergenNames(current.allergens ?? []));
  const then = new Set(allergenNames(candidate.allergens ?? []));
  return {
    costDelta,
    kcalDelta: a === null || b === null ? null : Math.round(b - a),
    allergensAdded: [...then].filter((x) => !now.has(x)),
    allergensRemoved: [...now].filter((x) => !then.has(x)),
  };
}

export function suggestSubstitutes(line: SuggestLine, products: Product[], limit = 3): Suggestion[] {
  const current = products.find((p) => p.id === line.productId);
  if (!current) return [];
  return products
    .filter((p) => p.id !== current.id && p.status === "ACTIVE" && p.category === current.category)
    .map((p) => {
      const impact = impactOf(line, current, p);
      const why = [`also ${current.category}`];
      const shared = overlap(p.name, current.name);
      if (shared) why.push("a similar name");
      if (impact.costDelta === null) why.push(`measured in ${p.yield_.nettUnit}, not ${line.nettUnit}`);
      return { product: p, ...impact, why, score: shared * 10 + (impact.costDelta === null ? 0 : 5) - impact.allergensAdded.length * 3 };
    })
    .sort((x, y) => y.score - x.score
      || (x.costDelta === null ? 1 : 0) - (y.costDelta === null ? 1 : 0)
      || Number(x.costDelta ?? 0) - Number(y.costDelta ?? 0)
      || x.product.name.localeCompare(y.product.name))
    .slice(0, limit)
    .map(({ score: _score, ...s }) => s);
}

/** The AI's ideas matched to the catalogue; anything else is "not stocked". */
export function matchIdeas(ideas: string[], products: Product[], currentId: string) {
  const stocked: Product[] = []; const notStocked: string[] = [];
  const current = products.find((p) => p.id === currentId);
  for (const idea of ideas.map((s) => s.trim()).filter(Boolean)) {
    // The ingredient itself, proposed back, is not a substitute.
    if (current && current.name.toLowerCase() === idea.toLowerCase()) continue;
    const exact = products.find((p) => p.id !== currentId && p.status === "ACTIVE" && p.name.toLowerCase() === idea.toLowerCase());
    const close = exact ?? products
      .filter((p) => p.id !== currentId && p.status === "ACTIVE" && overlap(p.name, idea) > 0)
      .sort((a, b) => overlap(b.name, idea) - overlap(a.name, idea))[0];
    if (close && !stocked.includes(close)) stocked.push(close);
    else if (!close) notStocked.push(idea);
  }
  return { stocked, notStocked };
}
