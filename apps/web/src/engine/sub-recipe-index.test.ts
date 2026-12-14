import { describe, expect, it } from "vitest";
import type { SubRecipe } from "@ccos/shared";
import { sortSubRecipes } from "./sub-recipe-index";

const sub = (id: string, name: string, totalCost: string, status = "ACTUAL", category = "Sauce") =>
  ({ id, name, totalCost, costPerUnit: totalCost, status, category }) as unknown as SubRecipe;

describe("sortSubRecipes (SRF-006)", () => {
  const list = [sub("1", "Jus", "1000"), sub("2", "Aioli", "900"), sub("3", "Beurre blanc", "12500.5")];

  it("sorts cost as a number, not as text", () => {
    expect(sortSubRecipes(list, "totalCost", "asc").map((s) => s.name)).toEqual(["Aioli", "Jus", "Beurre blanc"]);
    expect(sortSubRecipes(list, "totalCost", "desc").map((s) => s.name)).toEqual(["Beurre blanc", "Jus", "Aioli"]);
  });

  it("breaks ties by name, so the same list always reads the same", () => {
    const tied = [sub("9", "Zest", "5"), sub("8", "Aioli", "5")];
    expect(sortSubRecipes(tied, "totalCost", "asc").map((s) => s.name)).toEqual(["Aioli", "Zest"]);
    expect(sortSubRecipes(tied, "totalCost", "desc").map((s) => s.name)).toEqual(["Aioli", "Zest"]);
  });

  it("leaves the list it was given alone", () => {
    const copy = [...list];
    sortSubRecipes(list, "name", "asc");
    expect(list).toEqual(copy);
  });
});
