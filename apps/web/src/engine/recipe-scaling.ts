// ---------------------------------------------------------------------------
// RCP-005: a dish scaled by portions, by what there is to spend, or backwards
// from a food cost target
// ---------------------------------------------------------------------------
// Three questions a chef actually asks:
//   "I need 40 portions."                 -> by yield: factor = 40 / yield
//   "I have 150 to spend on this."        -> by cost:  factor = 150 / cost
//   "At this price I want 28 % food cost" -> reverse:  factor = 28 / current %
// The third scales the portion, not the batch: the same yield, each portion
// smaller or larger. Changing the portion is one answer to a target; changing
// the price is the other, so both are returned and neither is chosen here.
//
// Quantities to three decimals, as batch-scaling.ts does (a kitchen scale
// reads no finer). Money is decimal (AGENTS §3) and scaled from the recipe's
// own figures, so twice the batch is exactly twice the cost.
// ---------------------------------------------------------------------------

import Decimal from "decimal.js";
import type { Recipe } from "@ccos/shared";
import { toDecimal } from "./cost-engine";

export type RecipeScaleRequest =
  | { portions: Decimal.Value }
  | { spend: Decimal.Value }
  | { targetFoodCostPercent: Decimal.Value };

export type RecipeScaleResult =
  | {
      ok: true;
      factor: Decimal;
      scaled: Recipe;
      /** What a portion costs after scaling. */
      costPerPortion: string;
      /** Food cost % at the current price, after scaling; null with no price. */
      foodCostPercent: number | null;
      /** For a target: the price that meets it with the portion unchanged. */
      priceForTarget?: string;
    }
  | { ok: false; reason: string };

const qty = (n: Decimal) => n.toDecimalPlaces(3, Decimal.ROUND_HALF_UP).toNumber();

export function scaleRecipe(recipe: Recipe, request: RecipeScaleRequest): RecipeScaleResult {
  const cog = toDecimal(recipe.pricing.totalCog);
  const price = toDecimal(recipe.pricing.menuPrice);
  const yieldQty = toDecimal(recipe.portion.yieldQty);
  let factor: Decimal;
  let priceForTarget: string | undefined;
  let portionsChange = true;

  if ("portions" in request) {
    if (yieldQty.lte(0)) return { ok: false, reason: "This dish has no yield to scale from." };
    factor = toDecimal(request.portions).dividedBy(yieldQty);
  } else if ("spend" in request) {
    if (cog.lte(0)) return { ok: false, reason: "This dish has no cost yet, so there is nothing to scale a budget against." };
    factor = toDecimal(request.spend).dividedBy(cog);
  } else {
    const target = toDecimal(request.targetFoodCostPercent);
    if (target.lte(0) || target.gte(100)) return { ok: false, reason: "A food cost target is between 0 % and 100 %." };
    if (cog.lte(0)) return { ok: false, reason: "This dish has no cost yet, so no portion meets a target." };
    if (price.lte(0)) return { ok: false, reason: "This dish has no menu price, so it has no food cost % to aim at." };
    // Portion cost that meets the target at today's price, against today's.
    const perPortion = cog.dividedBy(yieldQty.gt(0) ? yieldQty : 1);
    factor = price.times(target).dividedBy(100).dividedBy(perPortion);
    priceForTarget = perPortion.dividedBy(target.dividedBy(100)).toFixed(2);
    portionsChange = false;
  }
  if (!factor.isFinite() || factor.lte(0)) return { ok: false, reason: "Scale by more than zero." };

  const scaledCog = cog.times(factor);
  const portions = portionsChange ? yieldQty.times(factor) : yieldQty;
  const costPerPortion = portions.gt(0) ? scaledCog.dividedBy(portions) : scaledCog;
  // Per portion, so a dish made in a bigger batch is no cheaper to sell.
  const foodCostPercent = price.gt(0)
    ? costPerPortion.dividedBy(price).times(100).toDecimalPlaces(1).toNumber()
    : null;

  const scaled: Recipe = {
    ...recipe,
    portion: { ...recipe.portion, yieldQty: qty(portions) },
    ingredientLines: recipe.ingredientLines.map((l) => ({
      ...l,
      nettQty: qty(toDecimal(l.nettQty).times(factor)),
      grossQty: qty(toDecimal(l.grossQty).times(factor)),
      lineCost: toDecimal(l.lineCost).times(factor).toFixed(2),
    })),
    pricing: {
      ...recipe.pricing,
      totalCost: toDecimal(recipe.pricing.totalCost).times(factor).toFixed(2),
      totalCog: scaledCog.toFixed(2),
      ...(foodCostPercent != null ? { foodCostPercent } : {}),
    },
  };
  return {
    ok: true,
    factor,
    scaled,
    costPerPortion: costPerPortion.toFixed(2),
    foodCostPercent,
    ...(priceForTarget ? { priceForTarget } : {}),
  };
}
