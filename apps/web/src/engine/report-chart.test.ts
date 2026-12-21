import { describe, expect, it } from "vitest";
import { buildChart, cellNumber, chartableColumns, niceTicks } from "./report-chart";

const sheet = {
  columns: [{ label: "Unit" }, { label: "Sales", numeric: true }, { label: "Cost", numeric: true }],
  rows: [["Kitchen", 1200, "300"], ["Bar", "1,050.5", null], ["", 0, "-20"]],
};

describe("report chart", () => {
  it("offers text columns as labels and numeric ones as figures", () => {
    expect(chartableColumns(sheet)).toEqual({ labels: [0], values: [1, 2] });
  });

  it("reads formatted numbers and keeps a blank a blank, not a zero", () => {
    expect(cellNumber("1,050.5")).toBe(1050.5);
    expect(cellNumber("AED 12.5")).toBe(12.5);
    expect(cellNumber("12%")).toBe(12);
    expect(cellNumber("")).toBeNull();
    expect(cellNumber(null)).toBeNull();
    expect(cellNumber("n/a")).toBeNull();
    const c = buildChart(sheet, "bar", 0, [1, 2]);
    expect(c.series[1].values).toEqual([300, null, -20]);
    expect(c.blanks).toEqual({ Cost: 1 });
    expect(c.labels[2]).toBe("(no name)");
    expect(c.refusal).toBeNull();
  });

  it("refuses a pie of two figures, of negatives, or of nothing", () => {
    expect(buildChart(sheet, "pie", 0, [1, 2]).refusal).toMatch(/one figure/);
    expect(buildChart(sheet, "pie", 0, [2]).refusal).toMatch(/negative/);
    expect(buildChart({ ...sheet, rows: [["A", 0, 0]] }, "pie", 0, [1]).refusal).toMatch(/zero or blank/);
    expect(buildChart(sheet, "pie", 0, [1]).refusal).toBeNull();
  });

  it("refuses stacking negatives and charting no figure or no rows", () => {
    expect(buildChart(sheet, "stacked", 0, [1, 2]).refusal).toMatch(/negative/);
    expect(buildChart(sheet, "line", 0, []).refusal).toMatch(/at least one/);
    expect(buildChart({ ...sheet, rows: [] }, "line", 0, [1]).refusal).toMatch(/no rows/);
  });

  it("makes round ticks that include zero", () => {
    expect(niceTicks(0, 1200)).toEqual([0, 250, 500, 750, 1000, 1250]);
    expect(niceTicks(-20, 300)[0]).toBeLessThanOrEqual(-20);
    expect(niceTicks(-20, 300)).toContain(0);
    expect(niceTicks(0, 0)).toEqual([0, 1]);
  });
});
