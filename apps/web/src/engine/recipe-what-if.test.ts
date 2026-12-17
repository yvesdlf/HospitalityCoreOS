import { describe, expect, it } from "vitest";
import { recipeWhatIf, type WhatIfLine } from "./recipe-what-if";

const lines: WhatIfLine[] = [
  // 0.2 kg nett of turbot at 40.00 gross with 50 % trim: 0.4 kg bought, 16.00.
  { id: "a", name: "Turbot", productId: "p1", nettQty: 0.2, nettUnit: "kg", refPercent: 50, costPerUnit: "40.00" },
  // 0.05 kg butter at 12.00, no trim: 0.60.
  { id: "b", name: "Butter", productId: "p2", nettQty: 0.05, nettUnit: "kg", refPercent: 0, costPerUnit: "12.00" },
];
const costs = { wastePercent: 0, inflationPercent: 0, menuPrice: "48.00" };

describe("a recipe what-if", () => {
  it("with no change, before and after are the card's own figures", () => {
    const r = recipeWhatIf(lines, {}, costs);
    expect([r.cogBefore, r.cogAfter, r.foodCostBefore, r.marginBefore]).toEqual(["16.60", "16.60", "34.6", "31.40"]);
    expect(r.lines.every((l) => !l.changed)).toBe(true);
  });
  it("prices a line at a new cost without touching the others", () => {
    const r = recipeWhatIf(lines, { prices: { a: "45.00" } }, costs);
    expect(r.lines.map((l) => l.after)).toEqual(["18.00", "0.60"]);
    expect([r.cogAfter, r.foodCostAfter, r.marginAfter]).toEqual(["18.60", "38.8", "29.40"]);
  });
  it("costs a substitute with its own trim at the same usable amount", () => {
    // Brill at 30.00 with 40 % trim: 0.2 / 0.6 = 0.333… kg bought, 10.00.
    const r = recipeWhatIf(lines, { substitutes: { a: { productId: "p9", name: "Brill", unit: "kg", refPercent: 40, costPerUnit: "30.00" } } }, costs);
    expect(r.lines[0]).toMatchObject({ name: "Brill (for Turbot)", after: "10.00", changed: true });
  });
  it("refuses a substitute measured in another unit instead of guessing", () => {
    const r = recipeWhatIf(lines, { substitutes: { b: { productId: "p8", name: "Olive oil", unit: "l", refPercent: 0, costPerUnit: "9" } } }, costs);
    expect(r.lines[1].refused).toBe("Olive oil is measured in l, the line in kg");
    expect(r.lines[1].after).toBe("0.60");
  });
  it("does not change the lines it was given", () => {
    const copy = JSON.stringify(lines);
    recipeWhatIf(lines, { prices: { a: "1" } }, costs);
    expect(JSON.stringify(lines)).toBe(copy);
  });
  it("says nothing about food cost for a dish with no price", () => {
    expect(recipeWhatIf(lines, {}, { ...costs, menuPrice: null }).foodCostAfter).toBeNull();
  });
});
