import { describe, expect, it } from "vitest";
import { diffVersions, showValue } from "./version-diff";

const v1 = {
  id: "r1", org_id: "o", version: 3, updated_at: "a", name: "Lamb shank", menu_price: "120000.00",
  allergens: ["CELERY"], method: ["Braise"],
  lines: [
    { id: "l1", line_number: 1, product_id: "lamb", sub_recipe_id: null, nett_qty: 0.4, nett_unit: "KG" },
    { id: "l2", line_number: 2, product_id: "salt", sub_recipe_id: null, nett_qty: 0.01, nett_unit: "KG" },
    { id: "l3", line_number: 3, product_id: null, sub_recipe_id: "jus", nett_qty: 0.1, nett_unit: "L" },
  ],
};

describe("diffVersions — AUD-003", () => {
  it("lists only the fields a person changed, not bookkeeping or number formatting", () => {
    const v2 = { ...v1, version: 4, updated_at: "b", menu_price: "125000", allergens: ["CELERY", "MUSTARD"] };
    expect(diffVersions(v1, v2).fields).toEqual([
      { key: "allergens", before: ["CELERY"], after: ["CELERY", "MUSTARD"] },
      { key: "menu_price", before: "120000.00", after: "125000" },
    ]);
    expect(diffVersions(v1, { ...v1, menu_price: 120000, version: 9 }).fields).toEqual([]);
  });

  it("tells added, removed and changed lines apart, and a re-added ingredient is a change", () => {
    const v2 = {
      ...v1,
      lines: [
        { id: "l1", line_number: 1, product_id: "lamb", sub_recipe_id: null, nett_qty: "0.45", nett_unit: "KG" },
        // The jus line was deleted and re-entered: a new id, the same preparation.
        { id: "l9", line_number: 2, product_id: null, sub_recipe_id: "jus", nett_qty: 0.1, nett_unit: "L" },
        { id: "l4", line_number: 3, product_id: "garlic", sub_recipe_id: null, nett_qty: 0.02, nett_unit: "KG" },
      ],
    };
    const d = diffVersions(v1, v2);
    expect(d.lines.map((l) => `${l.status} ${l.uses} ${l.fields.map((f) => `${f.key}:${showValue(f.before)}→${showValue(f.after)}`).join(" ")}`.trim()))
      .toEqual(["changed lamb nett_qty:0.4→0.45", "removed salt", "added garlic"]);
    // Renumbered, otherwise identical: not listed.
    expect(d.lines.find((l) => l.uses === "jus")).toBeUndefined();
  });

  it("finds nothing between a version and itself", () => {
    expect(diffVersions(v1, structuredClone(v1))).toEqual({ fields: [], lines: [] });
  });

  it("shows values as a person reads them", () => {
    expect([showValue(null), showValue([]), showValue(["A", "B"]), showValue(true), showValue("0.4500")])
      .toEqual(["—", "none", "A, B", "yes", "0.45"]);
  });
});
