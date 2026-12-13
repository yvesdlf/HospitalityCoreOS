import { describe, expect, it } from "vitest";
import type { Recipe } from "@ccos/shared";
import { byAllergen, isOnTheMenu, matrixRows } from "./allergen-matrix";

const dish = (over: Partial<Recipe>): Recipe => ({
  id: over.name ?? "d", name: "Dish", category: "Mains", status: "ACTUAL",
  allergens: [], mayContain: [], ...over,
} as unknown as Recipe);

describe("the printed matrix", () => {
  it("lists what a guest can order: live and live-under-revision, not drafts or discontinued", () => {
    expect(["ACTUAL", "UPDATE", "NEW", "PENDING", "DISCONTINUED"]
      .map((s) => isOnTheMenu({ status: s as Recipe["status"] }))).toEqual([true, true, false, false, false]);
    const rows = matrixRows([dish({ name: "Live" }), dish({ name: "Draft", status: "NEW" })], "menu");
    expect(rows.map((r) => r.recipe.name)).toEqual(["Live"]);
    expect(matrixRows([dish({ name: "Live" }), dish({ name: "Draft", status: "NEW" })], "all")).toHaveLength(2);
  });

  it("keeps may-contain apart from contains, and never lists an allergen as both", () => {
    const [row] = matrixRows([dish({ allergens: ["MILK"], mayContain: ["MILK", "PEANUTS", "lupin seeds?"] })], "menu");
    expect([...row.contains]).toEqual(["MILK"]);
    expect([...row.mayContain]).toEqual(["PEANUTS"]);
    expect(row.unmapped).toEqual(["may contain lupin seeds?"]);
  });

  it("by allergen names every regulated allergen, with the dishes that contain or may contain it", () => {
    const blocks = byAllergen(matrixRows([
      dish({ name: "Satay", allergens: ["PEANUTS"] }),
      dish({ name: "Cookie", mayContain: ["PEANUTS"] }),
    ], "menu"));
    expect(blocks).toHaveLength(14);
    const peanuts = blocks.find((b) => b.id === "PEANUTS")!;
    expect(peanuts.contains).toEqual(["Satay"]);
    expect(peanuts.mayContain).toEqual(["Cookie"]);
    expect(blocks.find((b) => b.id === "CELERY")!.contains).toEqual([]);
  });
});
