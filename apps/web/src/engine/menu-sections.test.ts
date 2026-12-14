import { describe, expect, it } from "vitest";
import { groupBySection, moveSection } from "./menu-sections";

describe("a menu as the guest reads it (MNU-001)", () => {
  const sections = [
    { id: "m", name: "Mains", sortOrder: 2 },
    { id: "s", name: "Starters", sortOrder: 1 },
  ];
  const items = [{ menuItemId: "a" }, { menuItemId: "b" }, { menuItemId: "c" }, { menuItemId: "d" }];

  it("orders sections and keeps an unplaced dish visible at the end", () => {
    const g = groupBySection(sections, items, { a: "m", b: "s", c: null, d: "gone" });
    expect(g.map((x) => [x.section?.name ?? null, x.items.map((i) => i.menuItemId)])).toEqual([
      ["Starters", ["b"]], ["Mains", ["a"]], [null, ["c", "d"]],
    ]);
  });

  it("moves a section one place and stops at the ends", () => {
    expect(moveSection(["s", "m", "d"], "m", -1)).toEqual(["m", "s", "d"]);
    expect(moveSection(["s", "m"], "s", -1)).toEqual(["s", "m"]);
    expect(moveSection(["s", "m"], "m", 1)).toEqual(["s", "m"]);
  });
});
