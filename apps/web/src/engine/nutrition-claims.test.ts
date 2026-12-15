import { describe, expect, it } from "vitest";
import { evaluateClaims, kcalOf, type ClaimInput } from "./nutrition-claims";

const sure = { incomplete: false, weightEstimated: false };
const base: ClaimInput = { fatG: 2, saturatesG: 0.5, carbsG: 10, sugarsG: 4, proteinG: 3, saltG: 0.2, liquid: false };
const verdict = (n: ClaimInput, key: string, ctx = sure) => evaluateClaims(n, ctx).find((c) => c.key === key)!;

describe("the Annex limits of 1924/2006, at the edges", () => {
  it.each([
    ["LOW_FAT", { fatG: 3 }, "MET"],
    ["LOW_FAT", { fatG: 3.01 }, "NOT_MET"],
    ["FAT_FREE", { fatG: 0.5 }, "MET"],
    ["FAT_FREE", { fatG: 0.51 }, "NOT_MET"],
    ["LOW_SUGARS", { sugarsG: 5 }, "MET"],
    ["LOW_SUGARS", { sugarsG: 5.1 }, "NOT_MET"],
    ["SUGARS_FREE", { sugarsG: 0.5 }, "MET"],
    ["LOW_SALT", { saltG: 0.3 }, "MET"],
    ["LOW_SALT", { saltG: 0.31 }, "NOT_MET"],
    ["VERY_LOW_SALT", { saltG: 0.1 }, "MET"],
    ["SALT_FREE", { saltG: 0.0125 }, "MET"],
    ["SALT_FREE", { saltG: 0.013 }, "NOT_MET"],
  ] as const)("%s with %o is %s", (key, over, want) => {
    expect(verdict({ ...base, ...over }, key).verdict).toBe(want);
  });

  it("halves the fat and sugar limits for a drink", () => {
    expect(verdict({ ...base, fatG: 2, liquid: true }, "LOW_FAT").verdict).toBe("NOT_MET");
    expect(verdict({ ...base, fatG: 1.5, liquid: true }, "LOW_FAT").verdict).toBe("MET");
    expect(verdict({ ...base, sugarsG: 3, liquid: true }, "LOW_SUGARS").verdict).toBe("NOT_MET");
  });

  it("checks low energy as kcal per 100 g from the Annex XIV factors", () => {
    const lean = { ...base, fatG: 1, carbsG: 5, proteinG: 2.75 }; // 9 + 20 + 11 = 40
    expect(kcalOf(lean)).toBe(40);
    expect(verdict(lean, "LOW_ENERGY").verdict).toBe("MET");
    expect(verdict({ ...lean, carbsG: 5.1 }, "LOW_ENERGY").verdict).toBe("NOT_MET");
  });

  it("counts protein as a share of energy: 20 % for high, 12 % for a source", () => {
    // 1 g fat, 10 g carbs, 4 g protein: 9 + 40 + 16 = 65 kcal; protein 24.6 %.
    const n = { ...base, fatG: 1, carbsG: 10, proteinG: 4 };
    expect(verdict(n, "HIGH_PROTEIN").verdict).toBe("MET");
    expect(verdict(n, "HIGH_PROTEIN").reason).toContain("24.6 %");
    const low = { ...n, proteinG: 2 }; // 8 / 57 = 14 %
    expect(verdict(low, "HIGH_PROTEIN").verdict).toBe("NOT_MET");
    expect(verdict(low, "SOURCE_OF_PROTEIN").verdict).toBe("MET");
  });
});

describe("what is not known is not a claim", () => {
  it("a figure that is not recorded is unknown, never met", () => {
    expect(verdict({ ...base, sugarsG: null }, "LOW_SUGARS")).toMatchObject({ verdict: "UNKNOWN", reason: "sugars is not recorded" });
    expect(verdict(base, "HIGH_FIBRE").verdict).toBe("UNKNOWN");
  });

  it("low saturated fat needs trans fat too, because the limit is on both", () => {
    expect(verdict(base, "LOW_SATURATED_FAT").reason).toMatch(/trans fat is not recorded/);
    expect(verdict({ ...base, transG: 0 }, "LOW_SATURATED_FAT").verdict).toBe("MET");
  });

  it("but saturates alone over the limit already fail it", () => {
    expect(verdict({ ...base, saturatesG: 2 }, "LOW_SATURATED_FAT").verdict).toBe("NOT_MET");
  });

  it("and so does more than 10 % of energy from saturates", () => {
    // 1 g saturates = 9 kcal of 9*2+40+12 = 70 → 12.9 %.
    expect(verdict({ ...base, saturatesG: 1, transG: 0 }, "LOW_SATURATED_FAT").verdict).toBe("NOT_MET");
  });

  it("a minimum cannot prove a low, but can disprove one", () => {
    const partial = { incomplete: true, weightEstimated: false };
    expect(verdict({ ...base, fatG: 1 }, "LOW_FAT", partial).verdict).toBe("UNKNOWN");
    expect(verdict({ ...base, fatG: 4 }, "LOW_FAT", partial).verdict).toBe("NOT_MET");
    expect(verdict({ ...base, fatG: 1, proteinG: 10 }, "HIGH_PROTEIN", partial).verdict).toBe("UNKNOWN");
  });

  it("a raw weight proves nothing per 100 g, either way", () => {
    const raw = { incomplete: false, weightEstimated: true };
    expect(verdict({ ...base, fatG: 1 }, "LOW_FAT", raw).verdict).toBe("UNKNOWN");
    expect(verdict({ ...base, fatG: 4 }, "LOW_FAT", raw).verdict).toBe("UNKNOWN");
    // A share of energy does not depend on weight.
    expect(verdict({ ...base, fatG: 1, carbsG: 10, proteinG: 4 }, "HIGH_PROTEIN", raw).verdict).toBe("MET");
  });
});
