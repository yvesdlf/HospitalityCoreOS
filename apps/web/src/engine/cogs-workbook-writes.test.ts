// What the workbook import would save, costed by the app's own cascade,
// against the reader's figures: the ticket's bar is totals within 0.01 and
// food cost within 0.1 point. Expected figures are worked by hand.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { Product } from "@ccos/shared";
import { planCogsWorkbook, type WorkbookPlan } from "./cogs-workbook";
import { planWorkbookWrites, type WorkbookWrites } from "./cogs-workbook-writes";
import { readCogsWorkbook } from "@/lib/xlsx-grid";
import { toDecimal } from "./cost-engine";

let plan: WorkbookPlan;
let writes: WorkbookWrites;
const opts = { currency: "IDR", taxPercent: 21 };
beforeAll(async () => {
  const buf = readFileSync(resolve(process.cwd(), "tests/fixtures/generic-cogs.xlsx"));
  plan = planCogsWorkbook(await readCogsWorkbook(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)));
  writes = planWorkbookWrites(plan, { products: [], subRecipes: [], recipes: [] }, opts);
});

const recipe = (n: string) => writes.recipes.find((r) => r.name === n)!;

describe("what the workbook import would save", () => {
  it("costs every dish the same in the app as in the reader, within 0.01", () => {
    expect(writes.disagreements).toEqual([]);
    for (const d of plan.dishes) {
      const r = recipe(d.name);
      expect(toDecimal(r.pricing.totalCog).minus(d.totalCost).abs().lte(0.01)).toBe(true);
      if (d.foodCostPercent) expect(Math.abs(r.pricing.foodCostPercent - d.foodCostPercent.toNumber())).toBeLessThanOrEqual(0.1);
    }
  });

  it("carries trim as Ref % and the pack price as the gross price", () => {
    const onion = writes.products.find((p) => p.name === "Generic Onion")!;
    expect(onion.yield_.refPercent).toBe(20); // 80 % used
    expect(onion.cost.grossPricePerUnit).toBe("10000.0000");
    expect(onion.cost.nettPricePerUnit).toBe("12500.0000");
  });

  it("imports nothing as live and no allergen as checked", () => {
    expect(writes.products.every((p) => p.status === "PENDING" && p.allergensNeedReview && p.freeFrom.length === 0)).toBe(true);
    expect([...writes.subRecipes, ...writes.recipes].every((r) => r.status === "NEW")).toBe(true);
  });

  it("puts a preparation after the ones it uses", () => {
    const names = writes.subRecipes.map((s) => s.name);
    expect(names.indexOf("Generic Beurre Blanc")).toBeLessThan(names.indexOf("Generic Herb Oil"));
    expect(names.filter((n) => n === "Generic Beurre Blanc")).toHaveLength(1);
  });

  it("links a dish line named by the index's alias to the card it means", () => {
    const line = recipe("Generic Fish Plate").ingredientLines[1];
    const sub = writes.subRecipes.find((s) => s.id === line.subRecipeId)!;
    expect(sub.name).toBe("Generic Beurre Blanc");
    expect(line.lineCost).toBe("3084.38"); // 0.05 × 61687.5, rounded to the cent for display
  });

  it("leaves what the catalogue already has alone, and says so", () => {
    const existing = { ...writes.products.find((p) => p.name === "Generic Butter")!, id: "real-butter", createdAt: "", updatedAt: "" } as Product;
    const again = planWorkbookWrites(plan, { products: [existing], subRecipes: [], recipes: [] }, opts);
    expect(again.products.some((p) => p.name === "Generic Butter")).toBe(false);
    expect(again.kept).toContainEqual({ kind: "product", name: "Generic Butter" });
    const blanc = again.subRecipes.find((s) => s.name === "Generic Beurre Blanc")!;
    expect(blanc.ingredientLines[0].productId).toBe("real-butter");
  });
});
