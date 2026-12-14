import { describe, expect, it } from "vitest";
import { searchRecipes, type RecipeCriteria } from "./recipe-search";

const dish = (id: string, over: Partial<any> = {}): any => ({
  id, name: `Dish ${id}`, category: "Mains", status: "ACTUAL", allergens: [] as string[],
  pricing: { menuPrice: "100", foodCostPercent: 30 }, ...over,
});
const none: RecipeCriteria = {
  query: "", category: "all", status: "all", showArchived: false,
  avoid: { avoid: [], showMayContain: false }, maxFoodCostPercent: null,
};

describe("searchRecipes (RCP-009)", () => {
  it("keeps dishes at or under a food cost ceiling", () => {
    const r = searchRecipes([dish("a"), dish("b", { pricing: { menuPrice: "100", foodCostPercent: 35.1 } })],
      { ...none, maxFoodCostPercent: 35 });
    expect(r.dishes.map((d) => d.id)).toEqual(["a"]);
  });

  it("does not count a dish with no price as cheap, and says how many it left out", () => {
    const r = searchRecipes([dish("a"), dish("free", { pricing: { menuPrice: "0", foodCostPercent: 0 } })],
      { ...none, maxFoodCostPercent: 35 });
    expect(r.dishes.map((d) => d.id)).toEqual(["a"]);
    expect(r.unpricedLeftOut).toBe(1);
    expect(searchRecipes([dish("free", { pricing: { menuPrice: "0", foodCostPercent: 0 } })], none).dishes).toHaveLength(1);
  });

  it("combines words, allergens and cost", () => {
    const r = searchRecipes(
      [dish("tart", { name: "Lemon tart", allergens: ["gluten"] }), dish("sorbet", { name: "Lemon sorbet" }), dish("x")],
      { ...none, query: "lemon", avoid: { avoid: ["gluten"], showMayContain: false }, maxFoodCostPercent: 40 },
    );
    expect(r.dishes.map((d) => d.id)).toEqual(["sorbet"]);
  });

  it("hides archived dishes unless asked", () => {
    const list = [dish("a"), dish("old", { status: "DISCONTINUED" })];
    expect(searchRecipes(list, none).dishes).toHaveLength(1);
    expect(searchRecipes(list, { ...none, showArchived: true }).dishes).toHaveLength(2);
  });

  it("answers in under 200 ms over 5 000 dishes, with every filter on", () => {
    const many = Array.from({ length: 5000 }, (_, i) =>
      dish(String(i), {
        name: `Dish ${i} ${i % 7 ? "braise" : "tart"}`,
        allergens: i % 3 ? ["milk"] : ["gluten", "eggs"],
        pricing: { menuPrice: i % 11 ? "100" : "0", foodCostPercent: i % 60 },
      }));
    const c: RecipeCriteria = { ...none, query: "tart", avoid: { avoid: ["gluten"], showMayContain: true }, maxFoodCostPercent: 30 };
    searchRecipes(many, c); // warm
    const t0 = performance.now();
    for (let i = 0; i < 5; i++) searchRecipes(many, c);
    expect((performance.now() - t0) / 5).toBeLessThan(200);
  });
});
