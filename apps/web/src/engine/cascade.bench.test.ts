import { describe, expect, it } from "vitest";
import { line, product, recipe, sub } from "./test-catalogue";
import { cascadeFrom, getDependents, type EntityState } from "./cascade";

/**
 * CST-004: a price change that reaches 1,000 dishes is re-costed in under
 * 10 seconds (the ticket's figure), and running it twice changes nothing.
 *
 * The catalogue is the shape that makes the dependency walk expensive: a
 * chain of preparations twenty deep (stock -> sauce -> ...), each also using
 * the changed product, plus 300 unrelated preparations the walk has to look
 * past, and 1,000 dishes on the end of the chain.
 */
function catalogue(): EntityState {
  const products = [product("flour", "10000"), product("salt", "5000")];
  const subRecipes = [];
  for (let i = 0; i < 300; i++) subRecipes.push(sub(`other-${i}`, [line({ productId: "salt", nettQty: 1 })]));
  let previous: string | null = null;
  for (let d = 0; d < 20; d++) {
    const lines = [line({ productId: "flour", nettQty: 100 })];
    if (previous) lines.push(line({ subRecipeId: previous, nettQty: 50 }));
    subRecipes.push(sub(`chain-${d}`, lines));
    previous = `chain-${d}`;
  }
  const recipes = [];
  for (let r = 0; r < 1000; r++) {
    recipes.push(recipe(`dish-${r}`, [
      line({ subRecipeId: `chain-${r % 20}`, nettQty: 120 }),
      line({ productId: "salt", nettQty: 2 }),
    ]));
  }
  for (let r = 0; r < 500; r++) recipes.push(recipe(`untouched-${r}`, [line({ productId: "salt", nettQty: 2 })]));
  return { products, subRecipes, recipes };
}

describe("cascade at the size the ticket names", () => {
  it("finds the 1,000 dishes and 20 preparations a flour price change reaches", () => {
    const deps = getDependents("flour", catalogue());
    expect(deps.recipeIds).toHaveLength(1000);
    expect(deps.subRecipeIds).toHaveLength(20);
  });

  it("re-costs them in under 10 seconds", () => {
    const state = catalogue();
    state.products[0] = product("flour", "12000");
    const t0 = performance.now();
    const out = cascadeFrom("flour", state);
    const ms = performance.now() - t0;
    expect(out.affected.recipeIds).toHaveLength(1000);
    // The ticket's bound. The run is reported so a slowdown shows before it fails.
    console.info(`cascade: 1000 dishes, 20-deep chain, ${ms.toFixed(0)} ms`);
    expect(ms).toBeLessThan(10_000);
  });

  it("is idempotent: a second run over its own result changes no figure", () => {
    const state = catalogue();
    state.products[0] = product("flour", "12000");
    const once = cascadeFrom("flour", state);
    const twice = cascadeFrom("flour", { products: state.products, subRecipes: once.subRecipes, recipes: once.recipes });
    const figures = (s: EntityState) => JSON.stringify([
      s.subRecipes.map((x) => [x.id, String(x.totalCost), String(x.costPerUnit)]),
      s.recipes.map((x) => [x.id, String(x.pricing.totalCog), x.ingredientLines.map((l) => String(l.lineCost))]),
    ]);
    expect(figures({ products: state.products, ...twice })).toBe(figures({ products: state.products, ...once }));
  });
});
