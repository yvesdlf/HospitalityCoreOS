import { describe, expect, it } from "vitest";
import { refPercentChanged, refPercentWarning } from "./waste-factor";

describe("refPercentWarning — PRD-003", () => {
  it("is silent at and below 50", () => {
    expect([0, 12.5, 50].map(refPercentWarning)).toEqual([null, null, null]);
    expect(refPercentWarning(null)).toBeNull();
    expect(refPercentWarning(Number.NaN)).toBeNull();
  });

  it("warns above 50, and says what the figure means", () => {
    const w = refPercentWarning(70);
    expect(w).toMatch(/only 30% of what is bought reaches the plate/);
    expect(w).toMatch(/Yield %/);
    expect(refPercentWarning(50.01)).not.toBeNull();
  });
});

describe("refPercentChanged", () => {
  it("compares at the column's two decimals", () => {
    expect(refPercentChanged(12.5, 12.500001)).toBe(false);
    expect(refPercentChanged(12.5, 12.51)).toBe(true);
    expect(refPercentChanged(10, 30)).toBe(true);
  });

  it("treats blank to a figure as a change, and blank to blank as none", () => {
    expect(refPercentChanged(null, 5)).toBe(true);
    expect(refPercentChanged(undefined, null)).toBe(false);
  });
});
