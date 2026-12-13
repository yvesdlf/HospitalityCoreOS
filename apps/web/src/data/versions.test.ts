import { describe, expect, it } from "vitest";
import { productFromVersion, recipeFromVersion } from "./versions";
import { recalculateAll } from "@/engine/cascade";
import { line, product, recipe } from "@/engine/test-catalogue";

describe("bringing a version back — AUD-004", () => {
  const lamb = product("lamb", "2");
  const salt = product("salt", "1");
  const current = recalculateAll({ products: [lamb, salt], subRecipes: [], recipes: [
    { ...recipe("r1", [line({ productId: "lamb", nettQty: 500, nettUnit: "g" })]), name: "Lamb shank v8", status: "ACTUAL", version: 8 },
  ] }).recipes[0];
  // As 0170 stores it: the row in database column names, lines without costs.
  const snapshot = {
    id: "r1", name: "Lamb shank", category: "Mains", status: "NEW", version: 3, menu_price: "900", yield_qty: 1, yield_unit: "por",
    waste_percent: 4, inflation_percent: 0, tax_percent: 21,
    lines: [
      { id: "a", line_number: 1, product_id: "lamb", sub_recipe_id: null, nett_qty: 400, nett_unit: "g", gross_qty: 400, gross_unit: "g", ref_percent: 0 },
      { id: "b", line_number: 2, product_id: "salt", sub_recipe_id: null, nett_qty: 10, nett_unit: "g", gross_qty: 10, gross_unit: "g", ref_percent: 0 },
    ],
  };

  it("puts back the old content, re-costed at today's prices", () => {
    const { recipe: r, leftOut } = recipeFromVersion(snapshot, current, [lamb, salt], []);
    expect(leftOut).toBe(0);
    expect(r.name).toBe("Lamb shank");
    expect(r.ingredientLines.map((l) => `${l.productId} ${l.nettQty} ${l.lineCost}`)).toEqual(["lamb 400 800.00", "salt 10 10.00"]);
    expect(r.pricing.menuPrice).toBe("900.00");
  });

  it("keeps today's status and version, so the save is an edit of what is there now", () => {
    const { recipe: r } = recipeFromVersion(snapshot, current, [lamb, salt], []);
    expect([r.status, r.version, r.id]).toEqual(["ACTUAL", 8, "r1"]);
  });

  it("leaves out a line whose ingredient has since been deleted, and counts it", () => {
    const { recipe: r, leftOut } = recipeFromVersion(snapshot, current, [lamb], []);
    expect(leftOut).toBe(1);
    expect(r.ingredientLines.map((l) => l.productId)).toEqual(["lamb"]);
  });

  it("keeps a product's current price: a version holds no costs", () => {
    const now = { ...lamb, name: "Lamb (new name)", version: 5, cost: { ...lamb.cost, grossPricePerUnit: "3" } };
    const p = productFromVersion({ id: "lamb", name: "Lamb", version: 2, status: "ACTIVE", allergens: ["CELERY"] }, now);
    expect([p.name, p.version, p.cost.grossPricePerUnit, p.allergens.join()]).toEqual(["Lamb", 5, "3", "CELERY"]);
  });
});
