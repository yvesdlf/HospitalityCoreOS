import { describe, expect, it } from "vitest";
import { nameScore, parseFdc, planUsdaImport } from "./usda-import";

const nutrient = (number: string, amount: number) => ({ nutrient: { number }, amount });
const sr = JSON.stringify({ SRLegacyFoods: [
  { fdcId: 173430, description: "Butter, salted", foodNutrients: [nutrient("208", 717), nutrient("204", 81.11), nutrient("203", 0.85), nutrient("307", 643), nutrient("320", 684)] },
  { fdcId: 169761, description: "Wheat flour, white, all-purpose, enriched, bleached", foodNutrients: [nutrient("268", 1523), nutrient("205", 76.31)] },
  { fdcId: 999, description: "", foodNutrients: [] },
]});

describe("reading FoodData Central", () => {
  it("reads nutrients by FDC number per 100 g, vitamin A from µg to mg, energy from kJ when there is no kcal", () => {
    const { foods, skipped } = parseFdc(sr);
    expect(skipped).toBe(1);
    expect(foods[0]).toEqual({ fdcId: "173430", description: "Butter, salted",
      per100g: { kcal: 717, fatG: 81.11, proteinG: 0.85, sodiumMg: 643, vitAMg: 0.684 } });
    expect(foods[1].per100g.kcal).toBeCloseTo(364.0, 1);
  });
  it("reads a search result and a single food download as well", () => {
    const search = JSON.stringify({ foods: [{ fdcId: 1, description: "Egg, whole, raw", foodNutrients: [{ nutrientNumber: "203", value: 12.6 }] }] });
    expect(parseFdc(search).foods[0].per100g).toEqual({ proteinG: 12.6 });
    const single = JSON.stringify({ fdcId: 2, description: "Salt, table", foodNutrients: [nutrient("307", 38758)] });
    expect(parseFdc(single).foods[0].per100g).toEqual({ sodiumMg: 38758 });
  });
});

describe("matching to products", () => {
  const { foods } = parseFdc(sr);
  it("prefers the food whose description holds the product's words", () => {
    expect(nameScore("Salted butter", "Butter, salted")).toBeGreaterThan(nameScore("Salted butter", "Wheat flour, white"));
  });
  it("plans changes, leaves out what the food lacks rather than zeroing it, and ticks only strong matches", () => {
    const [butter, flour, saffron] = planUsdaImport([
      { id: "p1", name: "Butter salted", nutrition: { kcal: 700, fatG: 81.11, carbsG: 0.06 } },
      { id: "p2", name: "Plain flour", nutrition: null },
      { id: "p3", name: "Saffron", nutrition: null },
    ], foods);
    expect(butter.food?.fdcId).toBe("173430");
    expect(butter.changes.map((c) => c.key)).toEqual(["kcal", "proteinG", "sodiumMg", "vitAMg"]);
    expect(butter.missing).toContain("carbsG");
    expect(butter.suggested).toBe(true);
    expect(flour.food?.fdcId).toBe("169761");
    expect(flour.suggested).toBe(false); // "plain" is not in the description: shown, not ticked
    expect(saffron.food).toBeNull();
    expect(saffron.suggested).toBe(false);
  });
  it("a number in a name must match, or the match stays weak", () => {
    expect(nameScore("Chicken stock 2", "Chicken stock 1")).toBeLessThan(0.6);
    expect(nameScore("Chicken stock 2", "Chicken stock 2")).toBeGreaterThan(0.6);
  });
  it("a food chosen by the person wins over the name match", () => {
    const [line] = planUsdaImport([{ id: "p1", name: "Butter salted", nutrition: null }], foods, { p1: "169761" });
    expect(line.food?.fdcId).toBe("169761");
    expect(line.suggested).toBe(true);
  });
});
