// ---------------------------------------------------------------------------
// What a set of price changes does to every preparation and dish, before it
// is applied (CST-006)
// ---------------------------------------------------------------------------
// The price list import showed which prices would move and said nothing
// about the dishes, so the moment somebody learned that a supplier's list
// had pushed the signature dish past its food cost target was after they
// had applied it.
//
// This runs the real cascade on a copy, one product at a time in file order,
// exactly as the import applies them (price-import-dialog.tsx), using the
// same product change (priceChangeToProductChanges) the apply sends. One
// engine and one transformation, so the preview cannot disagree with the
// figures the commit writes.
// ---------------------------------------------------------------------------

import Decimal from "decimal.js";
import type { Product } from "@ccos/shared";
import { cascadeFrom, type EntityState } from "./cascade";
import { toDecimal } from "./cost-engine";
import type { PriceChange } from "./price-import";

/** What applying one imported price changes on the product. Shared with the apply. */
export function priceChangeToProductChanges(change: PriceChange): Partial<Product> {
  return {
    cost: {
      ...change.product.cost,
      buyingPricePerUnit: change.newPrice,
      grossPricePerUnit: change.newPrice,
      nettPricePerUnit: change.newPrice,
    },
    // Merged, not replaced: a file carrying only kcal must not blank the
    // macros somebody entered by hand.
    ...(change.nutrition ? { nutrition: { ...change.product.nutrition, ...change.nutrition } } : {}),
  };
}

export interface CascadeLine {
  id: string;
  kind: "preparation" | "dish";
  name: string;
  /** A preparation's batch cost, or a dish's cost of goods. */
  before: Decimal;
  after: Decimal;
  delta: Decimal;
  /** Dishes only. */
  foodCostBefore: number | null;
  foodCostAfter: number | null;
}

export interface CascadePreview {
  /** Dishes first, biggest increase first; then preparations. */
  lines: CascadeLine[];
  dishes: number;
  preparations: number;
  /** Dishes at or under the line before and over it after. */
  crossing: CascadeLine[];
}

/** Below this a cost has not moved: the cascade rounds at 4 places. */
const MOVED = new Decimal("0.0001");

export function previewPriceCascade(changes: PriceChange[], state: EntityState, foodCostLine: number): CascadePreview {
  let products = state.products;
  let subRecipes = state.subRecipes;
  let recipes = state.recipes;
  for (const change of changes) {
    const patch = priceChangeToProductChanges(change);
    products = products.map((p) => (p.id === change.product.id ? { ...p, ...patch } : p));
    const result = cascadeFrom(change.product.id, { products, subRecipes, recipes });
    subRecipes = result.subRecipes;
    recipes = result.recipes;
  }

  const lines: CascadeLine[] = [];
  const subBefore = new Map(state.subRecipes.map((s) => [s.id, s]));
  for (const s of subRecipes) {
    const was = subBefore.get(s.id);
    if (!was) continue;
    const before = toDecimal(was.totalCost);
    const after = toDecimal(s.totalCost);
    if (after.minus(before).abs().lt(MOVED)) continue;
    lines.push({ id: s.id, kind: "preparation", name: s.name, before, after, delta: after.minus(before),
      foodCostBefore: null, foodCostAfter: null });
  }
  const recipeBefore = new Map(state.recipes.map((r) => [r.id, r]));
  for (const r of recipes) {
    const was = recipeBefore.get(r.id);
    if (!was) continue;
    const before = toDecimal(was.pricing.totalCog);
    const after = toDecimal(r.pricing.totalCog);
    if (after.minus(before).abs().lt(MOVED)) continue;
    lines.push({ id: r.id, kind: "dish", name: r.name, before, after, delta: after.minus(before),
      foodCostBefore: was.pricing.foodCostPercent, foodCostAfter: r.pricing.foodCostPercent });
  }
  lines.sort((a, b) =>
    a.kind !== b.kind ? (a.kind === "dish" ? -1 : 1) : b.delta.comparedTo(a.delta) || a.name.localeCompare(b.name));

  const dishes = lines.filter((l) => l.kind === "dish");
  return {
    lines,
    dishes: dishes.length,
    preparations: lines.length - dishes.length,
    crossing: dishes.filter((l) => (l.foodCostBefore ?? 0) <= foodCostLine && (l.foodCostAfter ?? 0) > foodCostLine),
  };
}

/** The preview as a report: every affected item, before and after. */
export function cascadePreviewRows(p: CascadePreview): { headers: string[]; rows: (string | number)[][] } {
  return {
    headers: ["Kind", "Name", "Cost before", "Cost after", "Change", "Food cost % before", "Food cost % after"],
    rows: p.lines.map((l) => [
      l.kind === "dish" ? "Dish" : "Preparation", l.name,
      l.before.toFixed(4), l.after.toFixed(4), l.delta.toFixed(4),
      l.foodCostBefore === null ? "" : l.foodCostBefore.toFixed(1),
      l.foodCostAfter === null ? "" : l.foodCostAfter.toFixed(1),
    ]),
  };
}
