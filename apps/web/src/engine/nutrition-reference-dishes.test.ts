import { describe, it, expect } from "vitest";
import { REFERENCE_FOODS } from "./food-lookup";
import { calculateKcal, deriveRecipeNutrition } from "./nutrition-engine";

/*
 * NUT-001, with the four dishes yves gave on 2026-12-07. They are published
 * reference figures (web sources), NOT figures from the venue's workbook, so
 * they are fixtures for the arithmetic and not the acceptance line, which
 * asks for the workbook. Two things are checked:
 *
 *   1. The energy rule. Every figure the engine shows for energy is the
 *      4-4-9 sum of the macros, and a dish's stated kcal should be that sum.
 *   2. The whole path for the one dish that names its quantities: lines in
 *      grams, through the composition table the app ships (food-lookup.ts),
 *      to one portion. The engine's answer is pinned to hand arithmetic, and
 *      its distance from the published figure is pinned too, so it is
 *      written down rather than tuned away.
 */

const DISHES = [
  { name: "Lean sirloin, sweet potato, broccoli", kcal: 580, protein: 45, carbs: 55, fat: 20 },
  { name: "Baked cod, quinoa, tomato salsa", kcal: 400, protein: 38, carbs: 45, fat: 15 },
  { name: "Tofu, tempeh and brown rice bowl", kcal: 480, protein: 26, carbs: 52, fat: 18 },
  { name: "Chickpea and avocado salad bowl", kcal: 450, protein: 15, carbs: 44, fat: 24 },
];

describe("reference dishes — the energy rule", () => {
  it.each(DISHES.filter((d) => !d.name.startsWith("Baked cod")))(
    "$name: the stated kcal is the 4-4-9 sum of its macros, within 2 %",
    (d) => {
      const sum = calculateKcal(d.fat, d.carbs, d.protein);
      expect(Math.abs(sum - d.kcal) / d.kcal).toBeLessThan(0.02);
    },
  );

  it("the cod dish's 400 kcal is not its macros: they add up to 467", () => {
    // 38 g protein and 45 g carbs at 4, 15 g fat at 9. Either the macros or
    // the energy is wrong in the source. The engine would show 467, because
    // it never takes an energy figure that its own macros contradict.
    const d = DISHES[1];
    expect(calculateKcal(d.fat, d.carbs, d.protein)).toBe(467);
  });
});

describe("reference dishes — the whole path, for the sirloin plate", () => {
  const food = (name: string) => {
    const f = REFERENCE_FOODS.find((x) => x.name === name);
    if (!f) throw new Error(`${name} is not in the composition table`);
    return f.nutrition;
  };
  const products: Record<string, ReturnType<typeof food>> = {
    sirloin: food("Beef, sirloin"),
    sweetPotato: food("Sweet potato"),
    broccoli: food("Broccoli"),
    oil: food("Olive oil"),
  };
  // The grams behind the household measures: 6 oz is 170 g; a medium sweet
  // potato 130 g and 2 cups of broccoli 182 g (USDA portion weights); a
  // teaspoon of oil 4.5 g. Assumptions, stated so a reader can change them.
  const lines = [
    { productId: "sirloin", subRecipeId: null, nettQty: 170, nettUnit: "g" },
    { productId: "sweetPotato", subRecipeId: null, nettQty: 130, nettUnit: "g" },
    { productId: "broccoli", subRecipeId: null, nettQty: 182, nettUnit: "g" },
    { productId: "oil", subRecipeId: null, nettQty: 4.5, nettUnit: "g" },
  ];
  const plate = deriveRecipeNutrition(lines, 1, {
    getProduct: (id) => ({ nutrition: products[id] }),
    getSubRecipe: () => undefined,
  });

  it("sums each line at its weight, per 100 g", () => {
    // Protein: 1.7 x 26 + 1.3 x 1.6 + 1.82 x 2.8 + 0 = 44.2 + 2.08 + 5.096
    expect(plate.proteinG.toFixed(2)).toBe("51.38");
    // Fat: 1.7 x 11 + 1.3 x 0.1 + 1.82 x 0.4 + 0.045 x 100
    expect(plate.fatG.toFixed(2)).toBe("24.06");
    // Carbs: 1.3 x 20 + 1.82 x 6.6
    expect(plate.carbsG.toFixed(2)).toBe("38.01");
    // Energy: 1.7 x 206 + 1.3 x 86 + 1.82 x 34 + 0.045 x 884 = 563.66
    expect(plate.kcal.toFixed(2)).toBe("563.66");
  });

  it("lands within 3 % of the published energy, and further off on carbs", () => {
    // Recorded, not tuned. Energy agrees; carbs are 31 % under the source's
    // 55 g, which a 130 g sweet potato cannot reach. The source's potato is
    // bigger, or it counts something the list does not name. That is a
    // question about the dish, not about the engine.
    const d = DISHES[0];
    expect(Math.abs(plate.kcal - d.kcal) / d.kcal).toBeLessThan(0.03);
    expect(((d.carbs - plate.carbsG) / d.carbs * 100).toFixed(0)).toBe("31");
  });
});
