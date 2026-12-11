import { describe, it, expect } from "vitest";
import {
  calculateContributionMargin,
  calculateCostPerGrossUnit,
  calculateCostPerNettUnit,
  calculateCostWithMargin,
  calculateFoodCostPercent,
  calculateGrossQty,
  calculateKcal,
  calculateLineCost,
  calculateMenuPriceFromInclTax,
  calculateRefPercent,
  calculateSubRecipeCostPerUnit,
  calculateTotalCog,
  calculateTotalWeight,
  calculateWasteAmount,
  calculateYieldPercent,
} from "./cost-engine";

/*
 * CST-002: every worked example in SRS Appendix A (docs/DOC1, §10.1), with
 * the figures as the spec prints them. Where the engine gives a different
 * answer on purpose, the test says which and why rather than leaving the
 * example out: an appendix that silently disagrees with the code is how the
 * next person "fixes" the code back to the defect.
 */

describe("Appendix A.1 — a product's own figures", () => {
  it("6 pieces of 500 g is 3000 g", () => {
    expect(calculateTotalWeight(6, 500).toString()).toBe("3000");
  });

  it("150 AED over 3000 g is 0.05 AED/g", () => {
    expect(calculateCostPerGrossUnit(150, 3000).toString()).toBe("0.05");
  });

  it("1000 g at 80 % yield trims 200 g, which is Ref% 20 and yield 80", () => {
    const waste = calculateWasteAmount(1000, 80);
    expect(waste.toString()).toBe("200");
    const ref = calculateRefPercent(waste, 1000);
    expect(ref.toString()).toBe("20");
    expect(calculateYieldPercent(ref).toString()).toBe("80");
  });

  it("0.05 AED/g at 80 % yield is 0.0625 AED per usable gram", () => {
    expect(calculateCostPerNettUnit("0.05", 80).toString()).toBe("0.0625");
  });

  it("10 g fat, 5 g carbs, 20 g protein is 190 kcal", () => {
    expect(calculateKcal(10, 5, 20).toString()).toBe("190");
  });

  it("refuses to divide by nothing rather than returning Infinity", () => {
    expect(calculateCostPerGrossUnit(150, 0).toString()).toBe("0");
    expect(calculateRefPercent(200, 0).toString()).toBe("0");
    expect(calculateCostPerNettUnit("0.05", 0).toString()).toBe("0");
  });
});

describe("Appendix A.2 — an ingredient line", () => {
  it("800 g nett at Ref% 20 is 1000 g gross", () => {
    expect(calculateGrossQty(800, 20).toString()).toBe("1000");
  });

  it("costs 50.00, not the appendix's 62.50: the trim is paid for once", () => {
    // The appendix multiplies the GROSS quantity (1000 g) by the NETT price
    // (0.0625). Both already carry the 20 % trim, so it is charged twice:
    // 62.50 is 50.00 / 0.8. The engine pairs gross quantity with the gross
    // price, which is what the workbook's own dishes reconcile to (the COGS
    // golden master in CI) and what engine/cascade.ts records as a bug once
    // shipped ("beef at 20 % trim would come out 25 % high").
    const { lineCost } = calculateLineCost(800, 20, "0.05");
    expect(lineCost.toFixed(2)).toBe("50.00");
    // The same money from the other side: usable grams at the usable price.
    expect(calculateCostPerNettUnit("0.05", 80).times(800).toFixed(2)).toBe("50.00");
    expect(calculateLineCost(800, 20, "0.0625").lineCost.toFixed(2)).toBe("62.50");
  });

  it("reproduces the beef line of Appendix C.1: 200 g at Ref% 20, 0.085/g", () => {
    const { grossQty, lineCost } = calculateLineCost(200, 20, "0.085");
    expect(grossQty.toString()).toBe("250");
    expect(lineCost.toFixed(2)).toBe("21.25");
  });
});

describe("Appendix A.3 — a dish's cost summary", () => {
  it("95 AED with 5 % VAT is 90.48 before VAT", () => {
    expect(calculateMenuPriceFromInclTax(95, 5).toFixed(2)).toBe("90.48");
  });

  it("28.50 plus 5 % is 29.925", () => {
    expect(calculateCostWithMargin("28.50", 5).toString()).toBe("29.925");
    // The same 5 % as the venue's waste buffer, which is how this app holds it.
    expect(calculateTotalCog("28.50", 5, 0).toString()).toBe("29.925");
  });

  it("leaves a contribution margin of 60.555 on a 90.48 menu price", () => {
    expect(calculateContributionMargin("90.48", "29.925").toString()).toBe("60.555");
  });

  it("is 33.07 % food cost on the menu price as entered, 90.48", () => {
    expect(calculateFoodCostPercent("29.925", "90.48").toFixed(2)).toBe("33.07");
  });

  it("is 33.08 % on the unrounded price, and the difference is the rounding", () => {
    // The appendix divides by 90.48, a price already rounded to the cent. From
    // 95 / 1.05 exactly the figure is 33.075 %, which rounds half up to 33.08.
    // This app holds the menu price excluding tax as the chef enters it
    // (cost-engine.ts, "Buffers, tax and the COG chain"), so the 33.07 case
    // above is the one a venue sees; this one pins the other on purpose.
    const exact = calculateMenuPriceFromInclTax(95, 5);
    expect(calculateFoodCostPercent("29.925", exact).toString()).toBe("33.075");
    expect(calculateFoodCostPercent("29.925", exact).toFixed(2)).toBe("33.08");
  });
});

describe("Appendix A.4 — a preparation's cost per unit", () => {
  it("45.00 over a 2000 g batch is 0.0225 per gram", () => {
    expect(calculateSubRecipeCostPerUnit("45.00", 2000).toString()).toBe("0.0225");
  });

  it("and 0.023625 per gram with 5 % on top", () => {
    expect(calculateSubRecipeCostPerUnit(calculateCostWithMargin("45.00", 5), 2000).toString())
      .toBe("0.023625");
  });
});

describe("rounding", () => {
  it("rounds half up, once, at the end", () => {
    // 60.555 is exactly representable in decimal, so this is the rounding
    // rule and not float noise: half up gives 60.56, banker's would give 60.56
    // too, and 0.125 tells them apart.
    expect(calculateContributionMargin("90.48", "29.925").toFixed(2)).toBe("60.56");
    expect(calculateCostWithMargin("0.125", 0).toFixed(2)).toBe("0.13");
  });

  it("keeps a per-gram price at full precision until it is shown", () => {
    // 0.023625 shown to four places is 0.0236; costed over 2000 g it must
    // still give 47.25, not 47.20.
    const perGram = calculateSubRecipeCostPerUnit(calculateCostWithMargin("45.00", 5), 2000);
    expect(perGram.toFixed(4)).toBe("0.0236");
    expect(perGram.times(2000).toFixed(2)).toBe("47.25");
  });
});
