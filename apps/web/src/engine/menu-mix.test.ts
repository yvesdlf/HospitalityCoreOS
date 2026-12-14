import { describe, expect, it } from "vitest";
import { dishesFromForecast } from "./menu-mix";

describe("dishes from a forecast and the menu mix (PRO-001)", () => {
  const mix = [
    { recipeId: "steak", units: 60 },
    { recipeId: "fish", units: 30 },
    { recipeId: "salad", units: 10 },
    { recipeId: "steak", units: 0 },
  ];

  it("splits the covers by each dish's share, times dishes a guest orders", () => {
    // 100 dishes sold to 50 guests: two dishes each. 80 guests -> 160 dishes.
    const r = dishesFromForecast(80, mix, 50);
    expect(r.dishesPerCover).toBe(2);
    expect(r.dishes).toEqual({ steak: 96, fish: 48, salad: 16 });
    expect(r.assumedOnePerCover).toBe(false);
  });

  it("rounds each dish up, never down", () => {
    expect(dishesFromForecast(7, mix, null).dishes).toEqual({ steak: 5, fish: 3, salad: 1 });
  });

  it("says when it assumed one dish a guest", () => {
    expect(dishesFromForecast(10, mix, 0).assumedOnePerCover).toBe(true);
  });

  it("gives nothing with no history or no guests", () => {
    expect(dishesFromForecast(10, [], 5).dishes).toEqual({});
    expect(dishesFromForecast(0, mix, 5).dishes).toEqual({});
  });
});
