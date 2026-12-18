import { describe, expect, it } from "vitest";
import { isoWeekday, resolvePar, type ParRule } from "./par-levels";

// The cases of supabase/tests/145, so the screen and par_for() agree.
const flour = { id: "f", parLevel: 500, reorderPoint: 100 };
const rule = (r: Partial<ParRule>): ParRule => ({
  id: Math.random().toString(), productId: "f", locationId: null, weekday: null, parLevel: 1, reorderPoint: null, ...r,
});
const rules = [
  rule({ weekday: 6, parLevel: 900, reorderPoint: 300 }),
  rule({ locationId: "plant", parLevel: 200 }),
  rule({ locationId: "plant", weekday: 6, parLevel: 400 }),
  rule({ productId: "other", weekday: 2, parLevel: 1 }),
];

describe("par by place and day (INV-004)", () => {
  it("reads weekdays as ISO, Monday 1 to Sunday 7", () => {
    expect(isoWeekday("2026-12-12")).toBe(6);
    expect(isoWeekday("2026-12-13")).toBe(7);
    expect(isoWeekday("2026-12-15")).toBe(2);
  });

  it("uses the product's own par when nothing more specific applies", () => {
    expect(resolvePar(flour, rules, { locationId: null, weekday: 2 })).toEqual({ parLevel: 500, reorderPoint: 100, source: "PRODUCT" });
  });

  it("takes the most specific rule", () => {
    expect(resolvePar(flour, rules, { locationId: null, weekday: 6 })).toMatchObject({ parLevel: 900, source: "DAY" });
    expect(resolvePar(flour, rules, { locationId: "plant", weekday: 2 })).toMatchObject({ parLevel: 200, source: "PLACE" });
    expect(resolvePar(flour, rules, { locationId: "plant", weekday: 6 })).toMatchObject({ parLevel: 400, source: "PLACE_AND_DAY" });
  });

  it("ignores another place's rule", () => {
    expect(resolvePar(flour, rules, { locationId: "bar", weekday: 2 })).toMatchObject({ parLevel: 500, source: "PRODUCT" });
  });
});

describe("the catalogue as it stands today", () => {
  it("replaces the par only where a rule applies", async () => {
    const { withParFor } = await import("./par-levels");
    const other = { id: "o", parLevel: 3, reorderPoint: null };
    const [f, o] = withParFor([flour, other], rules, { locationId: null, weekday: 6 });
    expect(f).toMatchObject({ parLevel: 900, reorderPoint: 300 });
    expect(o).toBe(other);
  });
});
