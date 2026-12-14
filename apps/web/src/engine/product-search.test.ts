import { describe, expect, it } from "vitest";
import { isBarcodeLike, searchProducts, withinEdits } from "./product-search";

const products = [
  { id: "1", name: "Parmesan, aged 24 months", brand: null, supplier: "Fine Cheese Co", category: "Dairy" },
  { id: "2", name: "Tomato purée", brand: "Mutti", supplier: null, category: "Dry goods" },
  { id: "3", name: "Unsalted butter", brand: null, supplier: "Butter Supplies", category: "Dairy" },
  { id: "4", name: "Eggs, free range", brand: null, supplier: null, category: "Dairy" },
  { id: "5", name: "Eel, smoked", brand: null, supplier: null, category: "Fish" },
  { id: "6", name: "Olive oil", brand: null, supplier: "Butter Supplies", category: "Oils" },
];
const ids = (r: { id: string }[]) => r.map((p) => p.id);

describe("product search (PRD-006)", () => {
  it("forgives a typo and ignores accents", () => {
    expect(ids(searchProducts(products, "parmesen"))).toEqual(["1"]);
    expect(ids(searchProducts(products, "tom puree"))).toEqual(["2"]);
    expect(ids(searchProducts(products, "tomatoe"))).toEqual(["2"]);
  });

  it("needs every word, and puts a name match above a supplier match", () => {
    expect(ids(searchProducts(products, "butter"))).toEqual(["3", "6"]);
    expect(ids(searchProducts(products, "butter oil"))).toEqual(["6"]);
  });

  it("does not let a short word drift: egg is not eel", () => {
    expect(ids(searchProducts(products, "egg"))).toEqual(["4"]);
  });

  it("finds a product by its barcode exactly, and never by a near one", () => {
    const codes = new Map([["5012345678900", "2"]]);
    expect(ids(searchProducts(products, "5012345678900", codes))).toEqual(["2"]);
    expect(ids(searchProducts(products, "5012345678901", codes))).toEqual([]);
    expect(isBarcodeLike("1234567")).toBe(false);
  });

  it("counts a swap of two letters as one slip", () => {
    expect(withinEdits("buttre", "butter", 1)).toBe(true);
    expect(withinEdits("bttre", "butter", 1)).toBe(false);
  });

  it("answers within 100 ms over five thousand products", () => {
    const many = Array.from({ length: 5000 }, (_, i) => ({
      id: String(i), name: `Product ${i} ${["flour", "sugar", "cream", "basil", "lemon"][i % 5]} grade ${i % 7}`,
      brand: `Brand ${i % 40}`, supplier: `Supplier ${i % 30}`, category: ["Dairy", "Dry", "Herbs"][i % 3],
    }));
    searchProducts(many, "warm");
    const t = performance.now();
    const r = searchProducts(many, "lemmon grad");
    const ms = performance.now() - t;
    expect(r.length).toBe(1000);
    expect(ms).toBeLessThan(100);
  });
});
