import { describe, it, expect } from "vitest";
import { recalculateAll, type EntityState } from "./cascade";
import { line, product, recipe, sub } from "./test-catalogue";
import { whereUsed } from "./where-used";

/*
 * SRF-004. Bones at 1 per gram make a stock; the stock goes into a sauce and
 * straight into a soup; the sauce goes into a steak; and a broth uses the
 * bones themselves. So for the bones: the stock and the broth are direct, the
 * sauce and the soup come through the stock, and the steak through the sauce.
 */
function kitchen(): EntityState {
  const bones = product("bones", "1");
  const stock = { ...sub("stock", [line({ productId: "bones", nettQty: 1000, nettUnit: "g" })]), name: "Stock" };
  const sauce = { ...sub("sauce", [line({ subRecipeId: "stock", nettQty: 500, nettUnit: "g" })], 500), name: "Sauce" };
  const soup = { ...recipe("soup", [line({ subRecipeId: "stock", nettQty: 300, nettUnit: "g" })]), name: "Soup" };
  const steak = { ...recipe("steak", [line({ subRecipeId: "sauce", nettQty: 50, nettUnit: "g" })]), name: "Steak" };
  const broth = { ...recipe("broth", [line({ productId: "bones", nettQty: 200, nettUnit: "g" })]), name: "Broth" };
  // Costed once, so "before" is what the catalogue says now.
  const costed = recalculateAll({ products: [bones], subRecipes: [stock, sauce], recipes: [soup, steak, broth] });
  return { products: [bones], subRecipes: costed.subRecipes, recipes: costed.recipes };
}

const shape = (u: ReturnType<typeof whereUsed>) =>
  u.map((x) => `${x.kind} ${x.name} ${x.direct ? "direct" : `via ${x.via}`}`);

describe("whereUsed — SRF-004", () => {
  it("tells what uses the thing itself from what reaches it through a preparation", () => {
    expect(shape(whereUsed("bones", kitchen()))).toEqual([
      "preparation Sauce via Stock",
      "preparation Stock direct",
      "dish Broth direct",
      "dish Soup via Stock",
      "dish Steak via Sauce",
    ]);
  });

  it("gives no cost change when nothing has been edited", () => {
    const used = whereUsed("bones", kitchen());
    expect(used.every((u) => u.delta === null && u.costAfter === null)).toBe(true);
    expect(used.find((u) => u.name === "Stock")?.cost.toFixed(2)).toBe("1000.00");
  });

  it("says what doubling the price of the bones does to each, before it is saved", () => {
    const state = kitchen();
    const dearer = { ...state.products[0], cost: { ...state.products[0].cost, grossPricePerUnit: "2" } };
    const used = whereUsed("bones", state, { product: dearer });
    const delta = (name: string) => used.find((u) => u.name === name)?.delta?.toFixed(2);
    // Stock: 1000 g at +1. Sauce: half the stock's batch. Broth: 200 g at +1,
    // plus the dish's 4 % inflation buffer. Soup: 300 g of a stock now 1 more
    // per gram, plus 4 %. Steak: 50 g of a sauce 1 more per gram, plus 4 %.
    expect(delta("Stock")).toBe("1000.00");
    expect(delta("Sauce")).toBe("500.00");
    expect(delta("Broth")).toBe("208.00");
    expect(delta("Soup")).toBe("312.00");
    expect(delta("Steak")).toBe("52.00");
    // And the store is untouched: the figures are a copy.
    expect(state.subRecipes.find((s) => s.id === "stock")?.totalCost).toBe("1000.00");
  });

  it("costs an edited preparation from its lines on screen, then everything above it", () => {
    const state = kitchen();
    const stock = state.subRecipes.find((s) => s.id === "stock")!;
    // Half the bones in the same 1000 g batch: half the cost per gram.
    const thinner = { ...stock, ingredientLines: [line({ productId: "bones", nettQty: 500, nettUnit: "g" })] };
    const used = whereUsed("stock", state, { subRecipe: thinner });
    expect(shape(used)).toEqual([
      "preparation Sauce direct",
      "dish Soup direct",
      "dish Steak via Sauce",
    ]);
    const delta = (name: string) => used.find((u) => u.name === name)?.delta?.toFixed(2);
    expect(delta("Sauce")).toBe("-250.00");
    expect(delta("Soup")).toBe("-156.00");
    expect(delta("Steak")).toBe("-26.00");
    // The thing being edited is not one of its own users.
    expect(used.some((u) => u.id === "stock")).toBe(false);
  });

  it("lists nothing for an ingredient nobody uses", () => {
    expect(whereUsed("salt", kitchen())).toEqual([]);
  });
});
