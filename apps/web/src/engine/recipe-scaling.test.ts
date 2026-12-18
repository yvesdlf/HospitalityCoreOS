import { describe, expect, it } from "vitest";
import { scaleRecipe } from "./recipe-scaling";

// 4 portions; 40 of ingredients a batch, so 10 a portion; sold at 25 -> 40 %.
const dish: any = {
  id: "d", name: "T dish", portion: { yieldQty: 4, yieldUnit: "por" },
  ingredientLines: [{ nettQty: 400, grossQty: 500, lineCost: "40.00" }],
  pricing: { menuPrice: "25", totalCost: "40", totalCog: "40", foodCostPercent: 40 },
};

describe("scaleRecipe (RCP-005)", () => {
  it("scales by portions, and a portion costs the same", () => {
    const r = scaleRecipe(dish, { portions: 10 });
    if (!r.ok) throw new Error(r.reason);
    expect(r.factor.toString()).toBe("2.5");
    expect(r.scaled.ingredientLines[0]).toMatchObject({ nettQty: 1000, grossQty: 1250, lineCost: "100.00" });
    expect(r.scaled.portion.yieldQty).toBe(10);
    expect(r.costPerPortion).toBe("10.00");
    expect(r.foodCostPercent).toBe(40);
  });

  it("scales to what there is to spend", () => {
    const r = scaleRecipe(dish, { spend: 100 });
    if (!r.ok) throw new Error(r.reason);
    expect(r.scaled.pricing.totalCog).toBe("100.00");
    expect(r.scaled.portion.yieldQty).toBe(10);
  });

  it("works backwards from a food cost target: a smaller portion, or a higher price", () => {
    const r = scaleRecipe(dish, { targetFoodCostPercent: 30 });
    if (!r.ok) throw new Error(r.reason);
    // 30 % of 25 is 7.50 a portion, against 10 today: three quarters of the portion.
    expect(r.factor.toString()).toBe("0.75");
    expect(r.scaled.portion.yieldQty).toBe(4);
    expect(r.scaled.ingredientLines[0].nettQty).toBe(300);
    expect(r.costPerPortion).toBe("7.50");
    expect(r.foodCostPercent).toBe(30);
    // Or keep the portion and charge 10 / 0.30.
    expect(r.priceForTarget).toBe("33.33");
  });

  it("refuses what it cannot answer rather than guessing", () => {
    expect(scaleRecipe({ ...dish, pricing: { ...dish.pricing, menuPrice: "0" } }, { targetFoodCostPercent: 30 }).ok).toBe(false);
    expect(scaleRecipe({ ...dish, pricing: { ...dish.pricing, totalCog: "0" } }, { spend: 50 }).ok).toBe(false);
    expect(scaleRecipe(dish, { targetFoodCostPercent: 120 }).ok).toBe(false);
    expect(scaleRecipe(dish, { portions: 0 }).ok).toBe(false);
  });
});
