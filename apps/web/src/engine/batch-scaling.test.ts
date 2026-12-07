import { describe, it, expect } from "vitest";
import { scaleSubRecipe } from "./batch-scaling";
import { line, sub } from "./test-catalogue";

/*
 * SRF-003. A stock written for a 1000 g batch: 600 g of bones at 0.05 a gram
 * (30.00), 0.25 kg of onion (5.00), 1.5 l of water (0.00).
 */
const stock = {
  ...sub("stock", [
    line({ productId: "bones", nettQty: 600, nettUnit: "g", grossQty: 600, lineCost: "30.00" }),
    line({ productId: "onion", nettQty: 0.25, nettUnit: "kg", grossQty: 0.3125, lineCost: "5.00" }),
    line({ productId: "water", nettQty: 1.5, nettUnit: "l", grossQty: 1.5, lineCost: "0" }),
  ]),
  totalCost: "35.00",
  costPerUnit: "0.03500",
};

const show = (r: ReturnType<typeof scaleSubRecipe>) =>
  r.ok ? r.scaled.ingredientLines.map((l) => `${l.nettQty} ${l.nettUnit} ${l.lineCost}`) : r.reason;

describe("scaleSubRecipe — SRF-003", () => {
  it("doubles every line, the batch and the cost", () => {
    const r = scaleSubRecipe(stock, { multiplier: 2 });
    expect(show(r)).toEqual(["1200 g 60.00", "0.5 kg 10.00", "3 l 0.00"]);
    expect(r.ok && r.scaled.batchYield.qty).toBe(2000);
    expect(r.ok && r.scaled.totalCost).toBe("70.00");
    expect(r.ok && r.scaled.costPerUnit).toBe("0.03500");
  });

  it("makes a quantity in another unit: 3 kg of a 1000 g batch is three times", () => {
    const r = scaleSubRecipe(stock, { make: 3, unit: "kg" });
    expect(r.ok && r.factor.toString()).toBe("3");
    expect(show(r)).toEqual(["1800 g 90.00", "0.75 kg 15.00", "4.5 l 0.00"]);
    // The gross side scales too: the trim does not change with the batch.
    expect(r.ok && r.scaled.ingredientLines[1].grossQty).toBe(0.938);
  });

  it("rounds a quantity to the gram a scale reads, and keeps the money exact", () => {
    // A third of the batch.
    const r = scaleSubRecipe(stock, { make: "333.333", unit: "g" });
    expect(show(r)).toEqual(["200 g 10.00", "0.083 kg 1.67", "0.5 l 0.00"]);
  });

  it("refuses a quantity it cannot relate to the batch, and says why", () => {
    const r = scaleSubRecipe(stock, { make: 2, unit: "l" });
    expect(r.ok).toBe(false);
    expect(show(r)).toMatch(/measured in g/);
  });

  it("refuses zero, a negative and nonsense rather than printing an empty sheet", () => {
    for (const m of [0, -1, "abc"]) {
      expect(scaleSubRecipe(stock, { multiplier: m }).ok).toBe(false);
    }
    expect(scaleSubRecipe({ ...stock, batchYield: { qty: 0, unit: "g" } }, { make: 1, unit: "kg" }).ok).toBe(false);
  });

  it("leaves the preparation it was given alone", () => {
    scaleSubRecipe(stock, { multiplier: 2 });
    expect(stock.ingredientLines[0].nettQty).toBe(600);
  });
});
