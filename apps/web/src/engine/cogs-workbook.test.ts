// The workbook import against tests/fixtures/generic-cogs.xlsx: the venue's
// layout with invented figures. Every expected number below was worked out
// by hand from the fixture's prices and quantities, not read from the
// fixture's cached results, so the import and the fixture cannot agree by
// sharing a mistake.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { planCogsWorkbook, type WorkbookPlan } from "./cogs-workbook";
import { readCogsWorkbook } from "@/lib/xlsx-grid";

let plan: WorkbookPlan;
beforeAll(async () => {
  const buf = readFileSync(resolve(process.cwd(), "tests/fixtures/generic-cogs.xlsx"));
  plan = planCogsWorkbook(await readCogsWorkbook(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)));
});

const product = (n: string) => plan.products.find((p) => p.name === n)!;
const sub = (n: string) => plan.subRecipes.find((s) => s.name === n)!;
const dish = (n: string) => plan.dishes.find((d) => d.name === n)!;
const problem = (re: RegExp) => plan.problems.filter((p) => re.test(p.reason));

describe("products", () => {
  it("cost per unit is pack price over pack size over the share used", () => {
    expect(product("Generic Butter").costPerUnit.toString()).toBe("80000"); // 40000 / 0.5
    expect(product("Generic Onion").costPerUnit.toString()).toBe("12500"); // 10000 / 1 / 0.8
    expect(product("Generic White Fish").costPerUnit.toString()).toBe("200000"); // 150000 / 0.75
  });
  it("reads contains and may contain, and never free from", () => {
    expect(product("Generic Cream").contains).toEqual(["MILK"]);
    expect(product("Generic Cream").mayContain).toEqual(["EGGS"]);
    expect(product("Generic Onion").contains).toEqual([]);
    expect(product("Generic Flour").contains).toEqual(["GLUTEN_CEREALS"]);
  });
  it("keeps the first of a duplicated name and reports the second, and reports a row with no price", () => {
    expect(plan.products.filter((p) => p.name === "Generic Onion")).toHaveLength(1);
    expect(product("Generic Onion").packPrice).toBe(10000);
    expect(problem(/Generic Onion: also on row 5/)).toHaveLength(1);
    expect(problem(/Generic Salt: no price/)).toHaveLength(1);
    expect(plan.products).toHaveLength(7);
  });
});

describe("sub-recipes", () => {
  it("costs a card and adds the sheet's waste", () => {
    const s = sub("Generic Beurre Blanc");
    expect(s.ingredientCost.toString()).toBe("35250"); // 16000 + 1250 + 18000
    expect(s.totalCost.toString()).toBe("37012.5"); // + 5 %
    expect(s.costPerUnit.toString()).toBe("61687.5"); // over 0.6
    expect(plan.params.subRecipeWastePercent).toBe(5);
  });
  it("divides by a final weight typed over the sum, not by the sum", () => {
    const s = sub("Generic Fish Velouté");
    expect(s.totalCost.toString()).toBe("67462.5");
    expect(s.yieldQty.toString()).toBe("0.5"); // the amounts add to 1.0
    expect(s.costPerUnit.toString()).toBe("134925");
  });
  it("costs a nested sub-recipe the sheet's own lookup leaves blank", () => {
    const s = sub("Generic Herb Oil");
    expect(s.lines[1].kind).toBe("sub-recipe");
    expect(s.lines[1].lineCost!.toString()).toBe("6168.75"); // 0.1 × 61687.5
    expect(s.lines[1].statedLineCost).toBeNull();
    expect(s.ingredientCost.toString()).toBe("8668.75");
    expect(s.statedIngredientCost).toBe(2500);
  });
  it("counts every line even where the sheet's SUM stops a row short", () => {
    const s = sub("Generic Lemon Butter");
    expect(s.ingredientCost.toString()).toBe("19500");
    expect(s.statedIngredientCost).toBe(19000);
  });
  it("reports an ingredient the workbook does not list, and a second card of the same name", () => {
    expect(problem(/Generic Saffron Glaze: Generic Saffron is not in the ingredients list/)).toHaveLength(1);
    expect(problem(/Generic Beurre Blanc: a second card/)).toHaveLength(1);
  });
});

describe("dishes", () => {
  it("finds a sub-recipe by the index's name for it", () => {
    const d = dish("Generic Fish Plate");
    expect(d.lines[1].kind).toBe("sub-recipe");
    expect(d.ingredientCost.toString()).toBe("39684.375"); // 36000 + 3084.375 + 600
    expect(d.totalCost.toString()).toBe("41271.75"); // + 4 %
    expect(d.foodCostPercent!.toFixed(4)).toBe("27.5145"); // of 150000
    expect(plan.params.plateWastePercent).toBe(4);
  });
  it("uses the typed yield through to the plate", () => {
    expect(dish("Generic Velouté Bowl").totalCost.toString()).toBe("35730.5"); // (33731.25 + 625) × 1.04
  });
  it("costs from the product price, not from a cost typed into the line", () => {
    const d = dish("Generic Herb Toast");
    expect(d.ingredientCost.toString()).toBe("2500");
    expect(d.lines[0].statedCostSource).toBe("typed");
    expect(d.statedIngredientCost).toBe(3000);
  });
  it("uses each line's own quantity where the sheet's formula slipped to another row", () => {
    const d = dish("Generic Lemon Tart");
    expect(d.lines[2].lineCost!.toString()).toBe("1500"); // 0.05 × 30000
    expect(d.lines[2].statedLineCost).toBe(6000);
    expect(d.ingredientCost.toString()).toBe("13500");
  });
  it("reports a line naming nothing the workbook has, and leaves it uncosted", () => {
    const d = dish("Generic Mystery Dish");
    expect(d.lines[1].kind).toBe("unresolved");
    expect(d.ingredientCost.toString()).toBe("2000");
    expect(problem(/Generic Mystery Dish: Generic Truffle is neither/)).toHaveLength(1);
  });
});
