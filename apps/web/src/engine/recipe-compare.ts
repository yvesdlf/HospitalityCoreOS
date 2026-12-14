// ---------------------------------------------------------------------------
// RCP-006: duplicate a dish, and compare two side by side
// ---------------------------------------------------------------------------
// The usual reason to duplicate is to try a variation ("the same tart with
// butter instead of margarine") and then decide between them, so the two
// halves of the ticket are one workflow: copy, change, compare.
//
// The comparison is per portion: two dishes made in different batch sizes are
// compared on what a guest is served, not on what the pot holds. Lines are
// matched by what they are (the same product or preparation), not by line
// number, because inserting a line would otherwise show every line after it
// as changed. Money is decimal (AGENTS §3).
// ---------------------------------------------------------------------------

import type { Recipe, NutritionPer100g } from "@ccos/shared";
import { toDecimal } from "./cost-engine";

/** A copy to be saved as a new dish: a draft, at version 1, named as a copy. */
export function duplicateRecipe(
  recipe: Recipe,
  existingNames: string[] = [],
): Omit<Recipe, "id" | "createdAt" | "updatedAt"> {
  const taken = new Set(existingNames.map((n) => n.toLowerCase()));
  let name = `${recipe.name} (copy)`;
  for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${recipe.name} (copy ${i})`;
  const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = recipe;
  return {
    ...rest,
    name,
    // A copy has not been approved by anybody: only a chef approves a dish.
    status: "NEW",
    version: 1,
    needsRecost: undefined,
    ingredientLines: recipe.ingredientLines.map((l) => ({ ...l, id: "" })),
  };
}

export interface LineDiff {
  key: string;
  /** Present in A, in B, or in both. */
  in: "a" | "b" | "both";
  qtyA: number | null;
  qtyB: number | null;
  unit: string;
  /** Per portion. */
  costA: string | null;
  costB: string | null;
}

export interface RecipeComparison {
  lines: LineDiff[];
  costPerPortion: { a: string; b: string; delta: string };
  foodCostPercent: { a: number | null; b: number | null; delta: number | null };
  nutrition: { field: keyof NutritionPer100g; a: number; b: number; delta: number }[];
}

const lineKey = (l: Recipe["ingredientLines"][number]) =>
  l.productId ? `p:${l.productId}` : `s:${l.subRecipeId}`;

function perPortion(r: Recipe) {
  const portions = toDecimal(r.portion.yieldQty);
  return portions.gt(0) ? portions : toDecimal(1);
}

function foodCost(r: Recipe, costPerPortion: ReturnType<typeof toDecimal>): number | null {
  const price = toDecimal(r.pricing.menuPrice);
  return price.gt(0) ? costPerPortion.dividedBy(price).times(100).toDecimalPlaces(1).toNumber() : null;
}

const NUTRIENTS: (keyof NutritionPer100g)[] = ["kcal", "fatG", "carbsG", "proteinG", "sodiumMg"];

export function compareRecipes(a: Recipe, b: Recipe): RecipeComparison {
  const pa = perPortion(a);
  const pb = perPortion(b);
  const byKey = new Map<string, LineDiff>();
  for (const l of a.ingredientLines) {
    const k = lineKey(l);
    const prev = byKey.get(k);
    const qty = toDecimal(l.nettQty).dividedBy(pa);
    const cost = toDecimal(l.lineCost).dividedBy(pa);
    byKey.set(k, {
      key: k, in: "a", unit: l.nettUnit,
      qtyA: toDecimal(prev?.qtyA ?? 0).plus(qty).toDecimalPlaces(3).toNumber(), qtyB: null,
      costA: toDecimal(prev?.costA ?? 0).plus(cost).toFixed(2), costB: null,
    });
  }
  for (const l of b.ingredientLines) {
    const k = lineKey(l);
    const prev = byKey.get(k);
    const qty = toDecimal(l.nettQty).dividedBy(pb);
    const cost = toDecimal(l.lineCost).dividedBy(pb);
    byKey.set(k, {
      key: k,
      in: prev && prev.qtyA != null ? "both" : "b",
      unit: prev?.unit ?? l.nettUnit,
      qtyA: prev?.qtyA ?? null,
      costA: prev?.costA ?? null,
      qtyB: toDecimal(prev?.qtyB ?? 0).plus(qty).toDecimalPlaces(3).toNumber(),
      costB: toDecimal(prev?.costB ?? 0).plus(cost).toFixed(2),
    });
  }
  const ca = toDecimal(a.pricing.totalCog).dividedBy(pa);
  const cb = toDecimal(b.pricing.totalCog).dividedBy(pb);
  const fa = foodCost(a, ca);
  const fb = foodCost(b, cb);
  return {
    lines: [...byKey.values()],
    costPerPortion: { a: ca.toFixed(2), b: cb.toFixed(2), delta: cb.minus(ca).toFixed(2) },
    foodCostPercent: {
      a: fa, b: fb,
      delta: fa != null && fb != null ? toDecimal(fb).minus(fa).toDecimalPlaces(1).toNumber() : null,
    },
    // nutritionPerPortion is already per portion.
    nutrition: NUTRIENTS.map((field) => {
      const va = Number(a.nutritionPerPortion?.[field] ?? 0);
      const vb = Number(b.nutritionPerPortion?.[field] ?? 0);
      return { field, a: va, b: vb, delta: toDecimal(vb).minus(va).toDecimalPlaces(1).toNumber() };
    }),
  };
}
