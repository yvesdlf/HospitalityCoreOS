import { describe, it, expect } from "vitest";
import { recalculateAll, type EntityState } from "./cascade";
import { cascadePreviewRows, previewPriceCascade, priceChangeToProductChanges } from "./cascade-preview";
import type { PriceChange } from "./price-import";
import { line, product, recipe, sub } from "./test-catalogue";

/*
 * CST-006. Bones at 1 per gram make a stock; the stock goes into a soup; a
 * broth uses bones and salt; a salad uses neither. Menu prices are 1000, and
 * each dish carries the 4 % inflation buffer, so food cost % = cost / 10.
 */
function kitchen(): EntityState {
  const bones = product("bones", "1");
  const salt = product("salt", "0.5");
  const leaves = product("leaves", "1");
  const stock = { ...sub("stock", [line({ productId: "bones", nettQty: 1000, nettUnit: "g" })]), name: "Stock" };
  const soup = { ...recipe("soup", [line({ subRecipeId: "stock", nettQty: 250, nettUnit: "g" })]), name: "Soup" };
  const broth = { ...recipe("broth", [line({ productId: "bones", nettQty: 200, nettUnit: "g" }),
                                      line({ productId: "salt", nettQty: 10, nettUnit: "g" })]), name: "Broth" };
  const salad = { ...recipe("salad", [line({ productId: "leaves", nettQty: 100, nettUnit: "g" })]), name: "Salad" };
  const costed = recalculateAll({ products: [bones, salt, leaves], subRecipes: [stock], recipes: [soup, broth, salad] });
  return { products: [bones, salt, leaves], subRecipes: costed.subRecipes, recipes: costed.recipes };
}

const change = (state: EntityState, id: string, newPrice: string): PriceChange => {
  const p = state.products.find((x) => x.id === id)!;
  return { product: p, oldPrice: p.cost.grossPricePerUnit, newPrice, percentChange: 0 };
};

describe("previewPriceCascade — CST-006", () => {
  it("gives the old and new cost of every preparation and dish the changes reach, and nothing else", () => {
    const state = kitchen();
    const p = previewPriceCascade([change(state, "bones", "1.5"), change(state, "salt", "1")], state, 30);
    expect(p.lines.map((l) => `${l.kind} ${l.name} ${l.before.toFixed(2)} → ${l.after.toFixed(2)} (${l.delta.toFixed(2)})`)).toEqual([
      // Dishes first, biggest rise first. Soup: 250 g of a stock now 0.5
      // more per gram, plus 4 %. Broth: 200 g bones +0.5 and 10 g salt +0.5,
      // plus 4 %. The salad uses neither and is not listed.
      "dish Soup 260.00 → 390.00 (130.00)",
      "dish Broth 213.20 → 322.40 (109.20)",
      "preparation Stock 1000.00 → 1500.00 (500.00)",
    ]);
    expect(p.dishes).toBe(2);
    expect(p.preparations).toBe(1);
  });

  it("names the dishes that cross the food cost line", () => {
    const state = kitchen();
    const p = previewPriceCascade([change(state, "bones", "1.5"), change(state, "salt", "1")], state, 30);
    // Soup 26.0 → 39.0 crosses 30; Broth 21.3 → 32.2 crosses too.
    expect(p.crossing.map((l) => `${l.name} ${l.foodCostBefore?.toFixed(1)}→${l.foodCostAfter?.toFixed(1)}`))
      .toEqual(["Soup 26.0→39.0", "Broth 21.3→32.2"]);
    expect(previewPriceCascade([change(state, "bones", "1.1")], state, 30).crossing).toEqual([]);
  });

  it("agrees with re-costing the whole catalogue from the new prices, so the preview is what the commit writes", () => {
    const state = kitchen();
    const changes = [change(state, "bones", "1.5"), change(state, "salt", "1")];
    const p = previewPriceCascade(changes, state, 30);
    const patched = state.products.map((x) => {
      const c = changes.find((ch) => ch.product.id === x.id);
      return c ? { ...x, ...priceChangeToProductChanges(c) } : x;
    });
    const full = recalculateAll({ ...state, products: patched });
    for (const l of p.lines) {
      const after = l.kind === "dish"
        ? full.recipes.find((r) => r.id === l.id)!.pricing.totalCog
        : full.subRecipes.find((s) => s.id === l.id)!.totalCost;
      expect(`${l.name} ${l.after.toFixed(4)}`).toBe(`${l.name} ${Number(after).toFixed(4)}`);
    }
    // And the catalogue it was given is untouched.
    expect(state.subRecipes[0].totalCost).toBe("1000.00");
    expect(state.products[0].cost.grossPricePerUnit).toBe("1");
  });

  it("is a report of before and after, line by line", () => {
    const state = kitchen();
    const { headers, rows } = cascadePreviewRows(previewPriceCascade([change(state, "bones", "1.5")], state, 30));
    expect(headers).toEqual(["Kind", "Name", "Cost before", "Cost after", "Change", "Food cost % before", "Food cost % after"]);
    expect(rows[0]).toEqual(["Dish", "Soup", "260.0000", "390.0000", "130.0000", "26.0", "39.0"]);
    expect(rows.at(-1)).toEqual(["Preparation", "Stock", "1000.0000", "1500.0000", "500.0000", "", ""]);
  });
});
