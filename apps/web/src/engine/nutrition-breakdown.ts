// ---------------------------------------------------------------------------
// NUT-006: where a dish's energy comes from
// ---------------------------------------------------------------------------
// Two views of the figures the panel already shows, from the same
// derivation (nettGrams and calculateLineNutrition), so they add up to it:
//
//   by ingredient  each line's energy and macros, and its share of the
//                  dish's energy. A line with no nutrition entered, or no
//                  weight we can read, is listed as such and given no
//                  share: an absence is not a zero (see nutritionCoverage).
//   macro split    energy from fat, carbohydrate and protein at the
//                  Atwater factors 9, 4 and 4, as shares of their sum.
//                  1169/2011 Annex XIV gives the same factors. Fibre,
//                  polyols and alcohol are not recorded, so the split is of
//                  the macros we have, and says so.
// ---------------------------------------------------------------------------

import { calculateLineNutrition, nettGrams, ZERO_NUTRITION, type NutritionLine, type NutritionSources } from "./nutrition-engine";

export interface IngredientContribution {
  name: string;
  state: "ok" | "no-data" | "no-weight";
  kcal: number; fatG: number; carbsG: number; proteinG: number;
  /** Share of the dish's energy, 0–100; null where the line was not counted. */
  sharePercent: number | null;
}

export interface MacroSplit { fatPercent: number; carbsPercent: number; proteinPercent: number }

export function nutritionBreakdown(
  lines: (NutritionLine & { name: string })[],
  sources: NutritionSources,
): { ingredients: IngredientContribution[]; split: MacroSplit | null } {
  const rows: IngredientContribution[] = lines.map((l) => {
    const n = l.productId ? sources.getProduct(l.productId)?.nutrition
      : l.subRecipeId ? sources.getSubRecipe(l.subRecipeId)?.nutritionPer100g : undefined;
    const has = !!n && (n.kcal > 0 || n.fatG > 0 || n.carbsG > 0 || n.proteinG > 0);
    if (!has) return { name: l.name, state: "no-data", kcal: 0, fatG: 0, carbsG: 0, proteinG: 0, sharePercent: null };
    const g = nettGrams(l);
    if (g === null) return { name: l.name, state: "no-weight", kcal: 0, fatG: 0, carbsG: 0, proteinG: 0, sharePercent: null };
    const v = calculateLineNutrition(g, n ?? ZERO_NUTRITION);
    return { name: l.name, state: "ok", kcal: v.kcal, fatG: v.fatG, carbsG: v.carbsG, proteinG: v.proteinG, sharePercent: 0 };
  });
  const total = rows.reduce((s, r) => s + r.kcal, 0);
  for (const r of rows) if (r.state === "ok") r.sharePercent = total > 0 ? (r.kcal / total) * 100 : 0;
  rows.sort((a, b) => (b.sharePercent ?? -1) - (a.sharePercent ?? -1) || a.name.localeCompare(b.name));

  const fat = rows.reduce((s, r) => s + r.fatG, 0) * 9;
  const carbs = rows.reduce((s, r) => s + r.carbsG, 0) * 4;
  const protein = rows.reduce((s, r) => s + r.proteinG, 0) * 4;
  const macros = fat + carbs + protein;
  return {
    ingredients: rows,
    split: macros > 0 ? { fatPercent: (fat / macros) * 100, carbsPercent: (carbs / macros) * 100, proteinPercent: (protein / macros) * 100 } : null,
  };
}
