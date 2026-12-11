// ---------------------------------------------------------------------------
// A dish's cost summary, and which band its food cost falls in
// ---------------------------------------------------------------------------
// Both lived inside components: the arithmetic in cost-summary-panel.tsx and
// the band rule in food-cost-indicator.tsx. Neither could be tested without
// rendering, so neither was. RCP-003 asks that the summary match SRS Appendix
// A.3 and that the bands be right; this is where that can be shown.
// ---------------------------------------------------------------------------

import Decimal from "decimal.js";
import {
  calculateContributionMargin,
  calculateFoodCostPercent,
  calculatePercentAmount,
  calculatePriceInclTax,
  calculateRecipeTotalCost,
  calculateRecommendedPrice,
  calculateTotalCog,
  roundToNearest,
  toDecimal,
  type MoneyInput,
} from "./cost-engine";

export interface RecipeCostInput {
  lines: { lineCost: MoneyInput }[];
  /** Price the chef sets, EXCLUDING tax and service. */
  menuPrice: MoneyInput;
  wastePercent: MoneyInput;
  inflationPercent: MoneyInput;
  taxPercent: MoneyInput;
  /** The venue's target food cost %. */
  targetPercent: MoneyInput;
  /** What a suggested price is rounded to in this currency. */
  priceStep: MoneyInput;
}

export interface RecipeCostSummary {
  totalCost: Decimal;
  wasteAmount: Decimal;
  inflationAmount: Decimal;
  totalWithMargin: Decimal;
  priceInclTax: Decimal;
  /**
   * Null when the dish has no menu price. Zero would be a claim — "this dish
   * costs nothing against its price" — and the band would colour it on target.
   */
  foodCostPercent: Decimal | null;
  contributionMargin: Decimal;
  recommendedAtTarget: Decimal;
  recommendedAt30: Decimal;
}

export function summariseRecipeCost(input: RecipeCostInput): RecipeCostSummary {
  const totalCost = calculateRecipeTotalCost(input.lines);
  const totalWithMargin = calculateTotalCog(totalCost, input.wastePercent, input.inflationPercent);
  const priced = toDecimal(input.menuPrice).gt(0);
  return {
    totalCost,
    wasteAmount: calculatePercentAmount(totalCost, input.wastePercent),
    inflationAmount: calculatePercentAmount(totalCost, input.inflationPercent),
    totalWithMargin,
    priceInclTax: calculatePriceInclTax(input.menuPrice, input.taxPercent),
    foodCostPercent: priced ? calculateFoodCostPercent(totalWithMargin, input.menuPrice) : null,
    contributionMargin: calculateContributionMargin(input.menuPrice, totalWithMargin),
    // Rounded for the currency: a suggestion is a starting point for a menu
    // price, and menus are quoted in round numbers. 30 % stays as the
    // conventional ceiling to compare against the venue's own target.
    recommendedAtTarget: roundToNearest(calculateRecommendedPrice(totalWithMargin, input.targetPercent), input.priceStep),
    recommendedAt30: roundToNearest(calculateRecommendedPrice(totalWithMargin, 30), input.priceStep),
  };
}

export type FoodCostBand = "unpriced" | "on-target" | "over" | "well-over";

/**
 * On target up to target + tolerance, over for the next five points, well
 * over beyond. The edges belong to the better band: exactly 27 % on a 25 ±2
 * target is on target, because that is what "within tolerance" says.
 *
 * Compared in decimal, so 27.000000000000004 from a float upstream cannot tip
 * a dish into the warning band, and rounded to the tenth the screen shows: a
 * figure written as 27,0 % is never coloured as if it were over 27.
 */
export function foodCostBand(
  percent: MoneyInput | null | undefined,
  target: MoneyInput,
  tolerance: MoneyInput,
): FoodCostBand {
  // Checked before toDecimal, which reads junk as zero: a NaN from upstream
  // would otherwise arrive here as 0 % and be coloured on target.
  if (percent == null || percent === "") return "unpriced";
  if (typeof percent === "number" && !Number.isFinite(percent)) return "unpriced";
  if (Decimal.isDecimal(percent) && !percent.isFinite()) return "unpriced";
  const pct = toDecimal(percent);
  const shown = pct.toDecimalPlaces(1, Decimal.ROUND_HALF_UP);
  const upper = toDecimal(target).plus(toDecimal(tolerance));
  if (shown.lte(upper)) return "on-target";
  if (shown.lte(upper.plus(5))) return "over";
  return "well-over";
}
