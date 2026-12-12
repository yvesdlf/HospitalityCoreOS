import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { OPTIONAL_FIELDS, isShown, normaliseHidden } from "./fields-shown";

describe("fields shown", () => {
  it("knows exactly the keys the database accepts (0183)", () => {
    const dir = resolve(__dirname, "../../../../supabase/migrations");
    const file = readdirSync(dir).find((f) => f.startsWith("0183_"))!;
    const sql = readFileSync(resolve(dir, file), "utf8");
    const inCheck = [...sql.slice(sql.indexOf("array[")).matchAll(/'([a-z_]+\.[a-z_]+)'/g)].map((m) => m[1]);
    expect(inCheck.sort()).toEqual(OPTIONAL_FIELDS.map((f) => f.key).sort());
  });

  it("never offers to hide allergens from anything but the dishes list", () => {
    const allergenKeys = OPTIONAL_FIELDS.filter((f) => /allergen/.test(f.key)).map((f) => f.key);
    expect(allergenKeys).toEqual(["dishes.allergens"]);
  });

  it("drops keys it does not know, so a stale setting hides nothing it does not name", () => {
    expect(normaliseHidden(["dishes.portions", "recipe.labels.allergens", "dishes.portions"])).toEqual(["dishes.portions"]);
    expect(isShown(["dishes.portions"], "dishes.portions")).toBe(false);
    expect(isShown([], "dishes.portions")).toBe(true);
  });
});
