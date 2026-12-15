import { describe, expect, it } from "vitest";
import { compareSameWeekday, monthGrid, sameWeekdaysBefore } from "./log-compare";

describe("same weekday", () => {
  it("looks back in whole weeks, newest first", () => {
    expect(sameWeekdaysBefore("2026-03-02", 3)).toEqual(["2026-02-23", "2026-02-16", "2026-02-09"]);
  });

  it("averages only the weeks that had the figure and says how many did not", () => {
    const r = compareSameWeekday("2026-03-02", [
      { onDate: "2026-03-02", covers: "110", netSales: "5000" },
      { onDate: "2026-02-23", covers: "100", netSales: "4000" },
      { onDate: "2026-02-16", covers: null, netSales: "4400" },
      // 2026-02-09: no log at all. 2026-02-02: a Monday with 0 covers is a real 0.
      { onDate: "2026-02-02", covers: "0", netSales: null },
    ]);
    expect(r.covers).toEqual({ today: "110", average: "50", changePercent: "120.0", weeksCounted: 2, weeksMissing: 2 });
    expect(r.netSales.average).toBe("4200.00");
    expect(r.netSales.changePercent).toBe("19.0");
    expect(r.netSales.weeksCounted).toBe(2);
  });

  it("has no comparison when nothing earlier is known", () => {
    const r = compareSameWeekday("2026-03-02", [{ onDate: "2026-03-02", covers: "80", netSales: null }]);
    expect(r.covers.average).toBeNull();
    expect(r.covers.changePercent).toBeNull();
    expect(r.covers.weeksMissing).toBe(4);
    expect(r.netSales.today).toBeNull();
  });

  it("does not divide by an average of nothing", () => {
    const r = compareSameWeekday("2026-03-02", [
      { onDate: "2026-03-02", covers: "10", netSales: null },
      { onDate: "2026-02-23", covers: "0", netSales: null },
    ]);
    expect(r.covers.average).toBe("0");
    expect(r.covers.changePercent).toBeNull();
  });

  it("adds money in decimal", () => {
    const r = compareSameWeekday("2026-03-02", [
      { onDate: "2026-02-23", covers: null, netSales: "1.00" },
      { onDate: "2026-02-16", covers: null, netSales: "1.01" },
    ], 2);
    // 1.005 in binary floating point is 1.00499…, which rounds down to 1.00.
    expect(r.netSales.average).toBe("1.01");
  });
});

describe("month grid", () => {
  it("starts on Monday and pads both ends", () => {
    const g = monthGrid(2026, 2); // 1 Feb 2026 is a Sunday
    expect(g[0]).toEqual([null, null, null, null, null, null, "2026-02-01"]);
    expect(g.flat().filter(Boolean)).toHaveLength(28);
    expect(g.every((w) => w.length === 7)).toBe(true);
  });
});
