import { describe, it, expect } from "vitest";
import { foodCostBand, summariseRecipeCost } from "./cost-summary";

/*
 * RCP-003. The summary is checked against SRS Appendix A.3 (the TENDERLOIN
 * PEPPER figures of Appendix C.1): 28.50 of ingredients, 5 % on top, a menu
 * price of 90.48 before VAT. The app holds the price before tax, as the chef
 * enters it, so 90.48 goes in and 95.00 comes out.
 */
describe("summariseRecipeCost — Appendix A.3", () => {
  const tenderloin = summariseRecipeCost({
    // Appendix C.1's six lines sum to 27.731; "..." stands for the rest of
    // the 28.50. One balancing line keeps the total the appendix states.
    lines: [
      { lineCost: "21.25" }, { lineCost: "0.075" }, { lineCost: "0.016" },
      { lineCost: "0.270" }, { lineCost: "1.920" }, { lineCost: "4.200" },
      { lineCost: "0.769" },
    ],
    menuPrice: "90.48",
    wastePercent: 5,
    inflationPercent: 0,
    taxPercent: 5,
    targetPercent: 25,
    priceStep: "0.5",
  });

  it("totals 28.50, and 29.925 with 5 % on top", () => {
    expect(tenderloin.totalCost.toFixed(2)).toBe("28.50");
    expect(tenderloin.totalWithMargin.toString()).toBe("29.925");
    expect(tenderloin.wasteAmount.toString()).toBe("1.425");
  });

  it("is 33.07 % food cost with a margin of 60.555", () => {
    expect(tenderloin.foodCostPercent?.toFixed(2)).toBe("33.07");
    expect(tenderloin.contributionMargin.toString()).toBe("60.555");
  });

  it("puts the guest price back at 95.00", () => {
    expect(tenderloin.priceInclTax.toFixed(2)).toBe("95.00");
  });

  it("suggests 119.50 to hit 25 %, and 100.00 for 30 %", () => {
    // 29.925 / 0.25 = 119.70 and 29.925 / 0.30 = 99.75, each to the half.
    expect(tenderloin.recommendedAtTarget.toFixed(2)).toBe("119.50");
    expect(tenderloin.recommendedAt30.toFixed(2)).toBe("100.00");
  });

  it("gives no food cost for a dish with no price, not 0 %", () => {
    const unpriced = summariseRecipeCost({
      lines: [{ lineCost: "10" }], menuPrice: 0, wastePercent: 0, inflationPercent: 0,
      taxPercent: 0, targetPercent: 25, priceStep: 1,
    });
    expect(unpriced.foodCostPercent).toBeNull();
    expect(foodCostBand(unpriced.foodCostPercent, 25, 2)).toBe("unpriced");
  });
});

describe("foodCostBand — 25 % target, ±2", () => {
  const band = (p: number | string | null) => foodCostBand(p, 25, 2);

  it("is on target up to and including 27 %", () => {
    expect([0, 23, 25, 27].map(band)).toEqual(["on-target", "on-target", "on-target", "on-target"]);
  });

  it("is over from just past 27 % to 32 %, and well over beyond", () => {
    expect([27.1, 30, 32].map(band)).toEqual(["over", "over", "over"]);
    expect([32.1, 33.07, 60].map(band)).toEqual(["well-over", "well-over", "well-over"]);
  });

  it("colours what the screen writes, so 27,0 % is never shown as over", () => {
    // Float noise from upstream, and a figure that rounds to 27.0.
    expect(band(27.000000000000004)).toBe("on-target");
    expect(band("27.04")).toBe("on-target");
    expect(band("27.05")).toBe("over");
  });

  it("calls a missing or broken figure unpriced, never on target", () => {
    expect([null, Number.NaN, Number.POSITIVE_INFINITY, ""].map(band))
      .toEqual(["unpriced", "unpriced", "unpriced", "unpriced"]);
  });

  it("follows the venue's own target", () => {
    expect(foodCostBand(30, 30, 3)).toBe("on-target");
    expect(foodCostBand(34, 30, 3)).toBe("over");
  });
});
