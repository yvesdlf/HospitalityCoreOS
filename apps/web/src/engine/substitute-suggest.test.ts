import { describe, expect, it } from "vitest";
import type { Product } from "@ccos/shared";
import { impactOf, matchIdeas, suggestSubstitutes } from "./substitute-suggest";
import { parseIdeas } from "./ai/tasks";

const nut = (kcal: number) => ({ fatG: 0, carbsG: 0, proteinG: 0, vitAMg: 0, vitCMg: 0, calciumMg: 0, ironMg: 0, sodiumMg: 0, kcal });
function product(id: string, name: string, o: Partial<{ category: string; unit: string; price: string; ref: number; kcal: number; allergens: string[]; status: string }> = {}): Product {
  return {
    id, name, category: o.category ?? "Dairy", status: (o.status ?? "ACTIVE") as Product["status"],
    cost: { grossPricePerUnit: o.price ?? "10" }, yield_: { nettUnit: o.unit ?? "kg", refPercent: o.ref ?? 0 },
    nutrition: o.kcal === undefined ? nut(0) : nut(o.kcal), allergens: o.allergens ?? [],
  } as unknown as Product;
}
const butter = product("b", "Butter unsalted", { price: "12.50", kcal: 717, allergens: ["milk"] });
const line = { productId: "b", nettQty: 0.2, nettUnit: "kg", refPercent: 0 };

describe("substitutes (AI-006)", () => {
  it("costs a swap in decimal and gives the energy change for the line", () => {
    const oil = product("o", "Coconut oil", { price: "8.10", kcal: 862 });
    const r = impactOf(line, butter, oil);
    expect(r.costDelta).toBe("-0.88"); // 0.2 × 8.10 − 0.2 × 12.50, no float residue
    expect(r.kcalDelta).toBe(290); // 200 g × (862 − 717) / 100
    expect(r.allergensRemoved).toEqual(["Milk"]);
    expect(r.allergensAdded).toEqual([]);
  });

  it("does not cost a candidate in another unit, and an unknown energy stays unknown", () => {
    const ghee = product("g", "Ghee", { unit: "l" });
    const r = impactOf(line, butter, ghee);
    expect(r.costDelta).toBeNull();
    expect(r.kcalDelta).toBeNull();
  });

  it("shows an added allergen", () => {
    const r = impactOf(line, product("x", "Oil", { price: "1" }), product("y", "Peanut butter", { allergens: ["peanuts"] }));
    expect(r.allergensAdded).toEqual(["Peanuts"]);
  });

  it("suggests only active products of the same category, similar names first", () => {
    const products = [butter,
      product("s", "Butter salted", { price: "13" }),
      product("c", "Cream cheese", { price: "5" }),
      product("m", "Milk", { unit: "l" }),
      product("d", "Butter old", { status: "DISCONTINUED" }),
      product("f", "Flour", { category: "Dry" })];
    const s = suggestSubstitutes(line, products);
    expect(s.map((x) => x.product.id)).toEqual(["s", "c", "m"]);
    expect(s[0].why).toContain("a similar name");
    expect(s[2].why).toContain("measured in l, not kg");
  });

  it("matches the AI's ideas to the catalogue and names the rest as not stocked", () => {
    const products = [butter, product("o", "Coconut oil"), product("g", "Ghee")];
    const r = matchIdeas(["ghee", "virgin coconut oil", "margarine", "butter unsalted"], products, "b");
    expect(r.stocked.map((p) => p.id)).toEqual(["g", "o"]);
    expect(r.notStocked).toEqual(["margarine"]);
    expect(parseIdeas('{"ideas":["Ghee"," ","Oil"]}')).toEqual(["Ghee", "Oil"]);
  });
});
