import { describe, expect, it } from "vitest";
import { compareRecipes, duplicateRecipe } from "./recipe-compare";

const line = (productId: string, nettQty: number, lineCost: string): any =>
  ({ id: `l-${productId}`, productId, subRecipeId: null, nettQty, nettUnit: "g", lineCost });
const base: any = {
  id: "a", name: "Tart", status: "ACTUAL", version: 7, createdAt: "x", updatedAt: "y",
  portion: { yieldQty: 2, yieldUnit: "por" },
  ingredientLines: [line("flour", 200, "4.00"), line("butter", 100, "6.00")],
  pricing: { menuPrice: "20", totalCog: "10.00" },
  nutritionPerPortion: { kcal: 400, fatG: 20, carbsG: 50, proteinG: 5, sodiumMg: 100 },
};

describe("duplicateRecipe (RCP-006)", () => {
  it("makes a new, unapproved draft with a name that is not taken", () => {
    const d = duplicateRecipe(base, ["Tart (copy)"]);
    expect(d).toMatchObject({ name: "Tart (copy 2)", status: "NEW", version: 1 });
    expect("id" in d).toBe(false);
    expect(d.ingredientLines.map((l) => l.id)).toEqual(["", ""]);
    expect(d.ingredientLines).toHaveLength(2);
  });
});

describe("compareRecipes (RCP-006)", () => {
  // Butter swapped for margarine, in a batch of 4 instead of 2.
  const b: any = {
    ...base, id: "b", portion: { yieldQty: 4, yieldUnit: "por" },
    ingredientLines: [line("flour", 400, "8.00"), line("margarine", 200, "4.00")],
    pricing: { menuPrice: "20", totalCog: "12.00" },
    nutritionPerPortion: { kcal: 380, fatG: 18, carbsG: 50, proteinG: 5, sodiumMg: 140 },
  };
  const c = compareRecipes(base, b);

  it("matches lines by what they are and compares per portion", () => {
    expect(c.lines).toEqual([
      { key: "p:flour", in: "both", unit: "g", qtyA: 100, qtyB: 100, costA: "2.00", costB: "2.00" },
      { key: "p:butter", in: "a", unit: "g", qtyA: 50, qtyB: null, costA: "3.00", costB: null },
      { key: "p:margarine", in: "b", unit: "g", qtyA: null, qtyB: 50, costA: null, costB: "1.00" },
    ]);
  });

  it("gives the cost, food cost and nutrition deltas per portion", () => {
    expect(c.costPerPortion).toEqual({ a: "5.00", b: "3.00", delta: "-2.00" });
    expect(c.foodCostPercent).toEqual({ a: 25, b: 15, delta: -10 });
    expect(c.nutrition.find((n) => n.field === "kcal")).toEqual({ field: "kcal", a: 400, b: 380, delta: -20 });
    expect(c.nutrition.find((n) => n.field === "sodiumMg")?.delta).toBe(40);
  });
});
