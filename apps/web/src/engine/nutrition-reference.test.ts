import { describe, expect, it } from "vitest";
import {
  per100gFromPortion,
  percentOfReference,
  portionGrams,
  referenceSet,
  saltGrams,
  withSalt,
} from "./nutrition-reference";

const n = { kcal: 500, fatG: 35, carbsG: 26, proteinG: 25, vitAMg: 0.4, vitCMg: 8, calciumMg: 80, ironMg: 7, sodiumMg: 1200 };

describe("nutrition against a reference", () => {
  it("uses the EU reference intakes from 1169/2011 Annex XIII", () => {
    const eu = referenceSet("EU_FIC");
    expect(percentOfReference(500, "kcal", eu)).toBe(25);
    expect(percentOfReference(35, "fatG", eu)).toBe(50);
    expect(percentOfReference(7, "ironMg", eu)).toBe(50);
    expect(percentOfReference(0.4, "vitAMg", eu)).toBe(50);
    expect(eu.footnote).toBe("Reference intake of an average adult (8 400 kJ/2 000 kcal)");
  });

  it("declares salt in the EU, as sodium x 2.5, and gives sodium no reference", () => {
    const eu = referenceSet("EU_FIC");
    expect(saltGrams(1200)).toBe(3);
    expect(percentOfReference(withSalt(n).saltG, "saltG", eu)).toBe(50);
    expect(percentOfReference(1200, "sodiumMg", eu)).toBeNull();
    expect(eu.declares).toBe("saltG");
  });

  it("uses the US Daily Values, sodium not salt", () => {
    const us = referenceSet("US_FDA");
    expect(percentOfReference(1150, "sodiumMg", us)).toBe(50);
    expect(percentOfReference(39, "fatG", us)).toBe(50);
    expect(percentOfReference(3, "saltG", us)).toBeNull();
  });

  it("an unknown code falls back to the EU set rather than to nothing", () => {
    expect(referenceSet("XX").code).toBe("EU_FIC");
    expect(referenceSet(null).code).toBe("EU_FIC");
  });

  it("weighs a portion from its ingredients, and refuses when one has no weight", () => {
    expect(portionGrams([{ nettQty: 0.3, nettUnit: "kg" }, { nettQty: 100, nettUnit: "g" }], 2)).toBe(200);
    expect(portionGrams([{ nettQty: 0.3, nettUnit: "kg" }, { nettQty: 1, nettUnit: "l" }], 2)).toBeNull();
    expect(portionGrams([], 1)).toBeNull();
    expect(portionGrams([{ nettQty: 1, nettUnit: "kg" }], 0)).toBeNull();
  });

  it("scales a 250 g portion to per 100 g", () => {
    const p = per100gFromPortion(withSalt(n), 250);
    expect(p.kcal).toBe(200);
    expect(p.fatG).toBe(14);
    expect(p.saltG).toBeCloseTo(1.2, 10);
  });
});
