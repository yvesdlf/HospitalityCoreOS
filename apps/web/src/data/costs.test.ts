import { describe, expect, it } from "vitest";
import { COST_COLUMNS, foldCosts, splitCosts } from "./costs";

describe("costs seam (IAM-003)", () => {
  it("folds an embedded cost row back into the catalogue row", () => {
    const row = { id: "p1", name: "Saffron", product_costs: { product_id: "p1", gross_price_per_unit: "50.00000" } };
    const out = foldCosts(row, "products");
    expect(out.gross_price_per_unit).toBe("50.00000");
    expect(out).not.toHaveProperty("product_costs");
    // The cost row's own key is not a product column and must not become one.
    expect(out).not.toHaveProperty("product_id");
  });

  it("leaves the cost columns absent when the reader may not see them", () => {
    // RLS hides the row, and PostgREST embeds null in its place.
    const out = foldCosts({ id: "p1", name: "Saffron", product_costs: null }, "products");
    expect(out).toEqual({ id: "p1", name: "Saffron" });
  });

  it("carries the stale mark of a dish through", () => {
    const out = foldCosts({ id: "r1", recipe_costs: { total_cost: 1, needs_recost: true } }, "recipes");
    expect(out.needs_recost).toBe(true);
  });

  it("splits every moved column off a mapped row, and nothing else", () => {
    const row = { name: "Paella", menu_price: 120000, total_cost: 30000, gross_profit: 90000, waste_percent: 5 };
    const { base, costs } = splitCosts("recipes", row);
    expect(base).toEqual({ name: "Paella", menu_price: 120000, waste_percent: 5 });
    expect(costs).toEqual({ total_cost: 30000, gross_profit: 90000 });
  });

  it("keeps a selling price on the dish: it is printed on the menu", () => {
    expect(COST_COLUMNS.recipes).not.toContain("menu_price");
  });
});
