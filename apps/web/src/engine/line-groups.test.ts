import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import { groupLines, hasGroups, tidyGroupLabel } from "./line-groups";

const line = (groupLabel: string | null, lineCost: string) => ({ groupLabel, lineCost: new Decimal(lineCost) });

describe("tidying a label the way the database requires", () => {
  it("trims, and turns blank into no group", () => {
    expect(tidyGroupLabel("  Sauce ")).toBe("Sauce");
    expect(tidyGroupLabel("   ")).toBeNull();
    expect(tidyGroupLabel(undefined)).toBeNull();
  });

  it("cuts a long label to 40 without leaving a trailing space", () => {
    const cut = tidyGroupLabel("a".repeat(39) + " bcd");
    expect(cut).toBe("a".repeat(39));
    expect(cut!.length).toBeLessThanOrEqual(40);
  });
});

describe("grouping lines", () => {
  it("puts a heading where the label changes, with a decimal subtotal", () => {
    const groups = groupLines([
      line("Sauce", "0.10"), line("Sauce", "0.20"), line("Garnish", "1.05"), line(null, "2.00"),
    ]);
    expect(groups.map((g) => g.label)).toEqual(["Sauce", "Garnish", null]);
    expect(groups.map((g) => g.start)).toEqual([0, 2, 3]);
    // 0.1 + 0.2 in binary floating point is 0.30000000000000004.
    expect(groups[0].subtotal.toFixed()).toBe("0.3");
  });

  it("keeps the card's order: a label that comes back is a second heading", () => {
    const groups = groupLines([line("Sauce", "1"), line("Garnish", "1"), line("Sauce", "1")]);
    expect(groups.map((g) => g.label)).toEqual(["Sauce", "Garnish", "Sauce"]);
  });

  it("treats 'Sauce ' and 'Sauce' as one group", () => {
    expect(groupLines([line("Sauce", "1"), line("Sauce ", "1")])).toHaveLength(1);
  });

  it("subtotals add up to the card's total: every line is costed", () => {
    const lines = [line("A", "1.11"), line(null, "2.22"), line("B", "3.33")];
    const sum = groupLines(lines).reduce((s, g) => s.plus(g.subtotal), new Decimal(0));
    expect(sum.toFixed(2)).toBe("6.66");
  });

  it("shows no headings on a card with no labels", () => {
    expect(hasGroups([line(null, "1"), line("  ", "1")])).toBe(false);
    expect(hasGroups([line(null, "1"), line("Base", "1")])).toBe(true);
  });
});
