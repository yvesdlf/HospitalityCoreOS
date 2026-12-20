import { describe, it, expect } from "vitest";
import {
  calculateKcal,
  calculateLineNutrition,
  calculateTotalNutrition,
  deriveRecipeNutrition,
  deriveSubRecipeNutrition,
  nettGrams,
  nutritionCoverage,
  ZERO_NUTRITION,
  type NutritionPer100g,
} from "./nutrition-engine";

/**
 * Worked by hand, not lifted from the code: each expected figure below is the
 * arithmetic a chef would do on paper with the per-100 g label. Before this
 * file the calculation itself had no test, and the only fixtures that touched
 * it carried zero nutrition — so a factor-of-a-thousand error in reading the
 * line's unit passed everything.
 */

const n = (over: Partial<NutritionPer100g>): NutritionPer100g => ({ ...ZERO_NUTRITION, ...over });

// Beef, per 100 g: 10 g fat, 20 g protein, 60 mg sodium, 170 kcal.
const beef = n({ fatG: 10, proteinG: 20, sodiumMg: 60, kcal: 170 });
// Rice, per 100 g: 1 g fat, 28 g carbs, 3 g protein, 130 kcal.
const rice = n({ fatG: 1, carbsG: 28, proteinG: 3, kcal: 130 });

const sources = (subs: Record<string, NutritionPer100g> = {}) => ({
  getProduct: (id: string) => ({ beef: { nutrition: beef }, rice: { nutrition: rice }, salt: { nutrition: ZERO_NUTRITION } } as Record<string, { nutrition: NutritionPer100g }>)[id],
  getSubRecipe: (id: string) => (subs[id] ? { nutritionPer100g: subs[id] } : undefined),
});

const line = (productId: string | null, nettQty: number, nettUnit?: string, subRecipeId: string | null = null) =>
  ({ productId, subRecipeId, nettQty, nettUnit });

describe("one line", () => {
  it("scales the per-100 g label to the quantity used", () => {
    // 90 g of beef is 0.9 of the label.
    const r = calculateLineNutrition(90, beef);
    expect(r.fatG).toBeCloseTo(9);
    expect(r.proteinG).toBeCloseTo(18);
    expect(r.sodiumMg).toBeCloseTo(54);
    expect(r.kcal).toBeCloseTo(153);
  });

  it("reads 0.09 KG as 90 g, not as 0.09 g", () => {
    // The stored lines are in kilograms. Read as grams, this dish carried a
    // thousandth of its calories.
    expect(nettGrams({ nettQty: 0.09, nettUnit: "KG" })).toBeCloseTo(90);
    const total = calculateTotalNutrition([line("beef", 0.09, "KG")], sources());
    expect(total.kcal).toBeCloseTo(153);
  });

  it("takes a quantity with no unit given as grams, as the arithmetic always assumed", () => {
    expect(nettGrams({ nettQty: 90 })).toBe(90);
  });

  it("will not weigh a litre, a portion or a piece", () => {
    // A litre of oil is not a kilogram, and nothing here knows what a portion
    // weighs. These are left out, not guessed.
    expect(nettGrams({ nettQty: 1, nettUnit: "L" })).toBeNull();
    expect(nettGrams({ nettQty: 1, nettUnit: "PORTION" })).toBeNull();
    expect(nettGrams({ nettQty: 2, nettUnit: "EA" })).toBeNull();
  });
});

describe("a dish", () => {
  it("sums its lines and divides by its portions", () => {
    // 0.36 KG beef (612 kcal, 36 g fat, 72 g protein)
    // + 0.5 KG rice (650 kcal, 5 g fat, 140 g carbs, 15 g protein)
    // = 1262 kcal, 41 g fat, 140 g carbs, 87 g protein, over 4 portions.
    const lines = [line("beef", 0.36, "KG"), line("rice", 0.5, "KG")];
    const p = deriveRecipeNutrition(lines, 4, sources());
    expect(p.kcal).toBeCloseTo(315.5);
    expect(p.fatG).toBeCloseTo(10.25);
    expect(p.carbsG).toBeCloseTo(35);
    expect(p.proteinG).toBeCloseTo(21.75);
  });

  it("does not let an unweighable line add anything, and says so", () => {
    const lines = [line("beef", 0.09, "KG"), line("rice", 1, "PORTION"), line("salt", 0.005, "KG")];
    expect(deriveRecipeNutrition(lines, 1, sources()).kcal).toBeCloseTo(153);
    // Beef counts; rice has data but no weight; salt has no data.
    const c = nutritionCoverage(lines, sources());
    expect({ ...c, gaps: c.gaps.map((g) => `${g.line.productId}:${g.reason}`) })
      .toEqual({ withData: 1, total: 3, unmeasured: 1, gaps: ["rice:NO_WEIGHT", "salt:NO_DATA"] });
  });
});

describe("a preparation, per 100 g", () => {
  it("divides the batch by its weight in hundreds of grams, whatever unit it is in", () => {
    // 1 KG beef + 1.5 KG rice = 1700 + 1950 = 3650 kcal in a 2.5 KG batch:
    // 25 units of 100 g, so 146 kcal per 100 g.
    const lines = [line("beef", 1, "KG"), line("rice", 1.5, "KG")];
    expect(deriveSubRecipeNutrition(lines, 2.5, sources(), "KG").kcal).toBeCloseTo(146);
    expect(deriveSubRecipeNutrition(lines, 2500, sources(), "g").kcal).toBeCloseTo(146);
  });

  it("gives no per-100 g figure for a batch counted in pieces", () => {
    const lines = [line("beef", 1, "KG")];
    expect(deriveSubRecipeNutrition(lines, 12, sources(), "PCS")).toEqual(ZERO_NUTRITION);
  });

  it("is read by a dish that uses it, by weight", () => {
    // 200 g of a preparation at 146 kcal per 100 g is 292 kcal.
    const prep = n({ kcal: 146, fatG: 4.6 });
    const total = calculateTotalNutrition([line(null, 0.2, "KG", "prep")], sources({ prep }));
    expect(total.kcal).toBeCloseTo(292);
    expect(total.fatG).toBeCloseTo(9.2);
  });
});

describe("kcal from the macros", () => {
  it("is 9 per gram of fat and 4 per gram of carbohydrate or protein", () => {
    expect(calculateKcal(10, 28, 20)).toBe(90 + 112 + 80);
  });
});
