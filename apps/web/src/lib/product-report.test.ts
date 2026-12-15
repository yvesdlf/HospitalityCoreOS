import { describe, expect, it } from "vitest";
import type { Product } from "@ccos/shared";
import { describeFilters, productListHtml, type ProductFilters } from "./product-report";

const none: ProductFilters = { search: "", category: "__all__", status: "__all__", reviewOnly: false, showArchived: false };

function product(over: Partial<Product> & { name: string }): Product {
  return {
    brand: null, category: "Dairy", supplier: "Farm Co", status: "ACTIVE",
    allergens: ["Milk"], allergensNeedReview: false,
    yield_: { yieldPercent: 100 }, cost: { nettPricePerUnit: "2.5" },
    ...over,
  } as unknown as Product;
}

const opts = (cost: boolean) => ({
  venueName: "Demo <Kitchen>",
  generatedAt: "15/12/2026, 09:00",
  columns: { category: true, supplier: false, pack: false, yield: false, cost },
  formatCost: () => "AED 2.5000",
  formatPack: () => "1 kg",
});

describe("describeFilters", () => {
  it("says archived products are left out even when nobody chose a filter", () => {
    expect(describeFilters(none)).toEqual(["Archived products left out"]);
  });
  it("names every filter in use", () => {
    expect(describeFilters({ search: " milk ", category: "Dairy", status: "ACTIVE", reviewOnly: true, showArchived: true }))
      .toEqual(["Matching “milk”", "Category: Dairy", "Status: active", "Only products whose allergens need checking"]);
  });
  it("does not claim archived products are left out when the status asks for them", () => {
    expect(describeFilters({ ...none, status: "DISCONTINUED" })).toEqual(["Status: discontinued"]);
  });
  it("is empty only when the list really is everything", () => {
    expect(describeFilters({ ...none, showArchived: true })).toEqual([]);
  });
});

describe("productListHtml", () => {
  it("writes the filters and the count at the top", () => {
    const html = productListHtml([product({ name: "Milk" }), product({ name: "Cream" })], { ...none, category: "Dairy" }, opts(true));
    expect(html).toContain("Filtered: Category: Dairy; Archived products left out. 2 products.");
  });
  it("says so when it is the whole catalogue", () => {
    expect(productListHtml([product({ name: "Milk" })], { ...none, showArchived: true }, opts(true))).toContain("Every product. 1 product.");
  });
  it("leaves costs out, and says so, for somebody who cannot see them", () => {
    const html = productListHtml([product({ name: "Milk" })], none, opts(false));
    expect(html).not.toContain("Unit cost");
    expect(html).not.toContain("AED");
    expect(html).toContain("Costs are not shown to you");
  });
  it("prints costs for somebody who can", () => {
    const html = productListHtml([product({ name: "Milk" })], none, opts(true));
    expect(html).toContain("<th>Unit cost</th>");
    expect(html).toContain("AED 2.5000");
  });
  it("follows the columns shown", () => {
    const html = productListHtml([product({ name: "Milk" })], none, opts(true));
    expect(html).toContain("<th>Category</th>");
    expect(html).not.toContain("<th>Supplier</th>");
  });
  it("marks an unchecked allergen list, and never prints silence as a claim", () => {
    const html = productListHtml([
      product({ name: "Pesto", allergens: ["Nuts"], allergensNeedReview: true }),
      product({ name: "Salt", allergens: [] }),
    ], none, opts(true));
    expect(html).toContain("Nuts <b>(to be checked)</b>");
    expect(html).toContain("None declared");
    expect(html).not.toMatch(/allergen.free|no allergens/i);
  });
  it("escapes what people typed", () => {
    const html = productListHtml([product({ name: "<img src=x onerror=alert(1)>" })], { ...none, search: "\"><script>" }, opts(true));
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("<script>");
    expect(html).toContain("Demo &lt;Kitchen&gt;");
  });
});
