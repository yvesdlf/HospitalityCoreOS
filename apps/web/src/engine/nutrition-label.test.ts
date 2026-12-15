import { describe, it, expect } from "vitest";
import { buildLabel, energyOf, roundEnergy, roundMacro, roundSalt, roundSaturates } from "./nutrition-label";

// The boundaries of each rule, from the EU 2012 tolerances guidance and the
// UAE.S GSO 2233:2019 table (the same steps). Each case sits on or either
// side of a threshold, because that is where a rounding rule goes wrong.

describe("energy: nearest 1 kJ/kcal, no decimals", () => {
  it.each([[0.4, "0"], [0.5, "1"], [254.49, "254"], [254.5, "255"], [1046.6, "1047"]])("%s → %s", (x, out) => {
    expect(roundEnergy(x)).toBe(out);
  });
});

describe("fat, carbohydrate, sugars, protein", () => {
  it.each([
    [10, "10 g"],        // ≥ 10: whole grams
    [10.5, "11 g"],
    [9.99, "10.0 g"],    // < 10 rounds to 0.1, even when that reads 10.0
    [9.94, "9.9 g"],
    [0.51, "0.5 g"],     // > 0.5: to 0.1
    [0.5, "<0.5 g"],     // ≤ 0.5: may be "0 g" or "<0.5 g"; calculated, so "<0.5 g"
    [0.01, "<0.5 g"],
    [0, "0 g"],          // an exact zero from the ingredients is a zero
  ])("%s g → %s", (x, out) => {
    expect(roundMacro(x)).toBe(out);
  });

  it("rounds half up in decimal, not in binary (1.05 is not 1.0)", () => {
    expect(roundMacro(1.05)).toBe("1.1 g");
    expect(roundMacro(2.25)).toBe("2.3 g");
  });
});

describe("saturates", () => {
  it.each([[10, "10 g"], [9.95, "10.0 g"], [0.11, "0.1 g"], [0.15, "0.2 g"], [0.1, "<0.1 g"], [0.05, "<0.1 g"], [0, "0 g"]])(
    "%s g → %s", (x, out) => expect(roundSaturates(x)).toBe(out),
  );
});

describe("salt", () => {
  it.each([
    [1, "1.0 g"], [1.25, "1.3 g"],       // ≥ 1: to 0.1
    [0.999, "1.00 g"], [0.0126, "0.01 g"], [0.015, "0.02 g"], // < 1 and > 0.0125: to 0.01
    [0.0125, "<0.01 g"], [0.001, "<0.01 g"], [0, "0 g"],      // ≤ 0.0125
  ])("%s g → %s", (x, out) => expect(roundSalt(x)).toBe(out));
});

describe("energy from the macronutrients (1169/2011 Annex XIV)", () => {
  it("uses 37/17/17 kJ and 9/4/4 kcal per gram", () => {
    expect(energyOf({ fatG: 10, carbsG: 20, proteinG: 5 })).toEqual({ kj: 370 + 340 + 85, kcal: 90 + 80 + 20 });
  });
});

const portion = { fatG: 12.3, saturatesG: 4.1, carbsG: 30, sugarsG: 2.04, proteinG: 18, saltG: 1.6 };

describe("an EU label", () => {
  const label = buildLabel("EU_1169", portion, 250);

  it("lists the seven mandatory nutrients in Annex XV's order", () => {
    expect(label.rows.map((r) => r.label)).toEqual([
      "Energy", "Fat", "of which saturates", "Carbohydrate", "of which sugars", "Protein", "Salt",
    ]);
    expect(label.rows.filter((r) => r.sub).map((r) => r.key)).toEqual(["saturates", "sugars"]);
  });

  it("gives energy in kJ and kcal, per 100 g of the portion as served and per portion", () => {
    const energy = label.rows[0];
    // 12.3·37 + 30·17 + 18·17 = 1,271.1 kJ; 12.3·9 + 30·4 + 18·4 = 302.7 kcal; ÷ 2.5 per 100 g
    expect(energy.perPortion).toBe("1271 kJ / 303 kcal");
    expect(energy.per100g).toBe("508 kJ / 121 kcal");
    expect(energy.percent).toBe("15 %");
  });

  it("rounds each per-100 g figure by its own nutrient's rule", () => {
    const by = Object.fromEntries(label.rows.map((r) => [r.key, r.per100g]));
    expect(by).toMatchObject({ fat: "4.9 g", saturates: "1.6 g", carbs: "12 g", sugars: "0.8 g", protein: "7.2 g", salt: "0.64 g" });
  });

  it("carries the footnote whose wording the regulation sets", () => {
    expect(label.footnote).toBe("*Reference intake of an average adult (8 400 kJ/2 000 kcal)");
    expect(label.missing).toEqual([]);
  });
});

describe("what a label must not do", () => {
  it("never prints a nutrient nobody recorded as zero, and says it is not ready", () => {
    const label = buildLabel("EU_1169", { ...portion, saturatesG: null, sugarsG: null }, 250);
    const sat = label.rows.find((r) => r.key === "saturates")!;
    expect(sat.per100g).toBeNull();
    expect(sat.perPortion).toBeNull();
    expect(label.missing).toEqual(["saturates", "sugars"]);
  });

  it("warns when per 100 g comes from raw weight rather than the dish as served", () => {
    expect(buildLabel("EU_1169", portion, 250, { weightFromIngredients: true }).warnings[0]).toMatch(/as served/);
  });

  it("refuses a portion with no weight rather than dividing by it", () => {
    expect(() => buildLabel("EU_1169", portion, 0)).toThrow(/weigh/);
  });

  it("shows a tiny share of the reference as <1 %, not 0 %", () => {
    const label = buildLabel("EU_1169", { ...portion, saltG: 0.02 }, 250);
    expect(label.rows.find((r) => r.key === "salt")!.percent).toBe("<1 %");
  });
});

describe("a UAE label", () => {
  const label = buildLabel("UAE_GSO_2233", portion, 250);

  it("names every row in English and Arabic", () => {
    expect(label.rows.every((r) => r.arabic && r.label)).toBe(true);
    expect(label.title).toContain("الحقائق التغذوية");
  });

  it("uses GSO 2233's reference values for % DV (saturated fat 20 g, sugars 90 g)", () => {
    const by = Object.fromEntries(label.rows.map((r) => [r.key, r.percent]));
    expect(by.saturates).toBe("21 %");
    expect(by.sugars).toBe("2 %");
    expect(label.percentHeading).toBe("% DV*");
  });

  it("rounds by the same steps as the EU", () => {
    expect(label.rows.map((r) => r.per100g)).toEqual(buildLabel("EU_1169", portion, 250).rows.map((r) => r.per100g));
  });
});
