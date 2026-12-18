import { describe, expect, it } from "vitest";
import { priceWhatIf, type WhatIfDish } from "./price-what-if";

const dishes: WhatIfDish[] = [
  { id: "a", name: "Burger", price: "12.30", cost: "4.10", unitsSold: 100 },
  { id: "b", name: "Salad", price: "9.00", cost: "2.70", unitsSold: 50 },
  { id: "c", name: "Soup", price: "6.00", cost: "0", unitsSold: 10 },
];

describe("a percentage rise", () => {
  const w = priceWhatIf(dishes, new Set(["a"]), { kind: "PERCENT", percent: 5 }, { roundTo: "0.50" });
  it("rounds up to the step", () => expect(w.lines[0].newPrice.toFixed(2)).toBe("13.00"));
  it("leaves the dishes not chosen alone", () => expect(w.lines[1]).toMatchObject({ changed: false }));
  it("adds up the period at the new prices, decimal", () => {
    // Burger 100 x (13.00 - 4.10) = 890 vs 820; others unchanged.
    expect(w.oldContribution.toFixed(2)).toBe("1195.00");
    expect(w.newContribution.toFixed(2)).toBe("1265.00");
    expect(w.newRevenue.minus(w.oldRevenue).toFixed(2)).toBe("70.00");
  });
  it("states the volume assumption", () => expect(w.assumption).toBe("Every dish is assumed to sell as many as it did."));
});

it("without a step, a price is kept to the cent, not 12.915", () =>
  expect(priceWhatIf(dishes, new Set(["a"]), { kind: "PERCENT", percent: 5 }).lines[0].newPrice.toFixed(3)).toBe("12.920"));

it("a fixed amount", () =>
  expect(priceWhatIf(dishes, new Set(["b"]), { kind: "AMOUNT", amount: "0.75" }).lines[1].newPrice.toFixed(2)).toBe("9.75"));

describe("a target food cost", () => {
  const w = priceWhatIf(dishes, new Set(["a", "b", "c"]), { kind: "TARGET_FOOD_COST", percent: 25 }, { roundTo: "0.10" });
  it("prices each dish at cost / target", () => {
    expect(w.lines[0].newPrice.toFixed(2)).toBe("16.40");
    expect(w.lines[0].newFoodCostPercent).toBe(25);
    expect(w.lines[1].newPrice.toFixed(2)).toBe("10.80");
  });
  it("says why a dish with no cost was left alone", () =>
    expect(w.lines[2]).toMatchObject({ changed: false, skipped: "no cost, so no price gives a food cost" }));
});

it("a cut that would make a dish free is refused for that dish", () => {
  const w = priceWhatIf(dishes, new Set(["b"]), { kind: "AMOUNT", amount: "-10" });
  expect(w.lines[1]).toMatchObject({ changed: false, skipped: "the rule would make it free or negative" });
});

it("a volume change applies to the changed dishes only, and is stated", () => {
  const w = priceWhatIf(dishes, new Set(["a"]), { kind: "PERCENT", percent: 10 }, { volumeChangePercent: -10 });
  expect(w.lines[0].newUnits).toBe(90);
  expect(w.lines[1].newUnits).toBe(50);
  expect(w.assumption).toContain("10 % fewer");
});

it("rounds up, so a small rise is not rounded away", () =>
  // 9.00 + 2 % is 9.18; to the nearest 0.50 that is 9.00 again, so up: 9.50.
  expect(priceWhatIf(dishes, new Set(["b"]), { kind: "PERCENT", percent: 2 }, { roundTo: "0.50" }).lines[1].newPrice.toFixed(2)).toBe("9.50"));
