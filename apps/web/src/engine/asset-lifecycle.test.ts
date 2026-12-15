import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { bookValueOn, depreciationProblem, depreciationSchedule, replaceSignal } from "./asset-lifecycle";

const s = (rows: ReturnType<typeof depreciationSchedule>) =>
  rows.map((r) => `${r.year} ${r.from}..${r.to} ${r.opening.toFixed(2)} -${r.charge.toFixed(2)} =${r.closing.toFixed(2)}`);

describe("straight line", () => {
  it("charges the same each year and ends on the residual", () => {
    expect(s(depreciationSchedule({ cost: 10000, residual: 1000, lifeYears: 3, method: "STRAIGHT_LINE", startOn: "2024-03-15" }))).toEqual([
      "1 2024-03-15..2025-03-14 10000.00 -3000.00 =7000.00",
      "2 2025-03-15..2026-03-14 7000.00 -3000.00 =4000.00",
      "3 2026-03-15..2027-03-14 4000.00 -3000.00 =1000.00",
    ]);
  });

  it("puts the rounding in the last year, so the total is exact", () => {
    const rows = depreciationSchedule({ cost: 1000, residual: 0, lifeYears: 3, method: "STRAIGHT_LINE", startOn: "2024-01-01" });
    expect(rows.map((r) => r.charge.toFixed(2))).toEqual(["333.33", "333.33", "333.34"]);
    expect(rows[2].closing.toFixed(2)).toBe("0.00");
  });
});

describe("declining balance", () => {
  it("double-declines, then switches to straight line and lands on the residual", () => {
    // 2/5 = 40 %: 4000, 2400, 1440. Year 4: 40 % of 2160 is 864, straight
    // line (2160 - 500) / 2 is 830, so 864. Year 5 takes what is left to 500.
    const rows = depreciationSchedule({ cost: 10000, residual: 500, lifeYears: 5, method: "DECLINING_BALANCE", startOn: "2024-01-01" });
    expect(rows.map((r) => r.charge.toFixed(2))).toEqual(["4000.00", "2400.00", "1440.00", "864.00", "796.00"]);
    expect(rows[4].closing.toFixed(2)).toBe("500.00");
  });

  it("switches as soon as straight line gives more", () => {
    // 40 % over 4 years, residual 0: 4000, 2400; year 3, 40 % of 3600 is
    // 1440 but straight line 3600 / 2 is 1800, so it switches.
    const rows = depreciationSchedule({ cost: 10000, residual: 0, lifeYears: 4, method: "DECLINING_BALANCE", rate: 0.4, startOn: "2024-01-01" });
    expect(rows.map((r) => r.charge.toFixed(2))).toEqual(["4000.00", "2400.00", "1800.00", "1800.00"]);
  });

  it("never goes below the residual", () => {
    const rows = depreciationSchedule({ cost: 1000, residual: 900, lifeYears: 3, method: "DECLINING_BALANCE", startOn: "2024-01-01" });
    for (const r of rows) expect(r.closing.gte(900)).toBe(true);
    expect(rows[2].closing.toFixed(2)).toBe("900.00");
  });
});

it("a 29 February start runs to 28 February", () => {
  const rows = depreciationSchedule({ cost: 100, residual: 0, lifeYears: 1, method: "STRAIGHT_LINE", startOn: "2024-02-29" });
  expect(`${rows[0].from}..${rows[0].to}`).toBe("2024-02-29..2025-02-27");
});

it("refuses what it cannot schedule, with the reason", () => {
  expect(depreciationProblem({ cost: 100, residual: 0, lifeYears: 3, method: "STRAIGHT_LINE", startOn: null })).toBe("no commissioning date");
  expect(depreciationProblem({ cost: 0, residual: 0, lifeYears: 3, method: "STRAIGHT_LINE", startOn: "2024-01-01" })).toBe("no purchase cost");
  expect(depreciationProblem({ cost: 100, residual: 100, lifeYears: 3, method: "STRAIGHT_LINE", startOn: "2024-01-01" })).toContain("residual");
  expect(depreciationProblem({ cost: 100, residual: 0, lifeYears: 2.5, method: "STRAIGHT_LINE", startOn: "2024-01-01" })).toContain("whole number");
});

it("book value is the closing value of the last year ended", () => {
  const rows = depreciationSchedule({ cost: 10000, residual: 1000, lifeYears: 3, method: "STRAIGHT_LINE", startOn: "2024-03-15" });
  expect(bookValueOn(rows, 10000, "2025-03-14").toFixed(2)).toBe("10000.00");
  expect(bookValueOn(rows, 10000, "2025-03-15").toFixed(2)).toBe("7000.00");
  expect(bookValueOn(rows, 10000, "2030-01-01").toFixed(2)).toBe("1000.00");
});

describe("replace signal", () => {
  it("is not judged without a purchase cost", () =>
    expect(replaceSignal({ purchaseCost: null, repairsLast12: 9999, ageYears: 20, lifeYears: 5 })).toEqual(["NOT_KNOWN"]));
  it("past its life", () =>
    expect(replaceSignal({ purchaseCost: 1000, repairsLast12: 0, ageYears: 5, lifeYears: 5 })).toEqual(["PAST_LIFE"]));
  it("repairs at half its cost new, exactly, count", () =>
    expect(replaceSignal({ purchaseCost: 1000, repairsLast12: new Decimal("500.00"), ageYears: 1, lifeYears: 5 })).toEqual(["REPAIRS_HIGH"]));
  it("just under half does not", () =>
    expect(replaceSignal({ purchaseCost: 1000, repairsLast12: "499.99", ageYears: 1, lifeYears: null })).toEqual([]));
});
