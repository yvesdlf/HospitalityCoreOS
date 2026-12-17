import { describe, expect, it } from "vitest";
import { ZERO_NUTRITION } from "./nutrition-engine";
import { nutritionBreakdown } from "./nutrition-breakdown";

const n = (o: Partial<typeof ZERO_NUTRITION>) => ({ ...ZERO_NUTRITION, ...o });
const products: Record<string, { nutrition?: typeof ZERO_NUTRITION }> = {
  butter: { nutrition: n({ fatG: 80, proteinG: 1, kcal: 724 }) },
  potato: { nutrition: n({ carbsG: 17, proteinG: 2, kcal: 77 }) },
  salt: { nutrition: n({}) },
  milk: { nutrition: n({ fatG: 3.5, carbsG: 5, proteinG: 3.4, kcal: 64 }) },
};
const sources = { getProduct: (id: string) => products[id], getSubRecipe: () => undefined };
const line = (productId: string, nettQty: number, nettUnit = "kg") => ({ name: productId, productId, subRecipeId: null, nettQty, nettUnit });

describe("where a dish's energy comes from", () => {
  const r = nutritionBreakdown([line("potato", 1), line("butter", 0.1), line("salt", 0.01), line("milk", 0.2, "l")], sources);
  it("gives each weighed ingredient its share, biggest first, adding to the whole", () => {
    // Potato 770 kcal, butter 724: shares of 1494.
    expect(r.ingredients.slice(0, 2).map((i) => [i.name, i.sharePercent!.toFixed(1)])).toEqual([["potato", "51.5"], ["butter", "48.5"]]);
    expect(r.ingredients.filter((i) => i.state === "ok").reduce((s, i) => s + i.sharePercent!, 0)).toBeCloseTo(100, 9);
  });
  it("lists an ingredient with no data or no weight, without a share", () => {
    expect(r.ingredients.find((i) => i.name === "salt")).toMatchObject({ state: "no-data", sharePercent: null });
    expect(r.ingredients.find((i) => i.name === "milk")).toMatchObject({ state: "no-weight", sharePercent: null });
  });
  it("splits energy between the macros at 9, 4 and 4", () => {
    // Fat 80 g → 720; carbs 170 g → 680; protein 21 g → 84. Sum 1484.
    const s = r.split!;
    expect([s.fatPercent, s.carbsPercent, s.proteinPercent].map((x) => x.toFixed(1))).toEqual(["48.5", "45.8", "5.7"]);
  });
  it("has no split when no macro is known, rather than a third each", () => {
    expect(nutritionBreakdown([line("salt", 0.01)], sources).split).toBeNull();
  });
});
