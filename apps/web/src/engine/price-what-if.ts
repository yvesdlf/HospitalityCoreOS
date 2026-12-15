// ---------------------------------------------------------------------------
// MNU-003: what a batch of price changes would do, before anybody makes it
// ---------------------------------------------------------------------------
// Takes the dishes as menu engineering sees them (price, cost per portion,
// units sold in the period) and a rule applied to a chosen set, and says what
// each dish and the whole period would have earned at the new prices.
//
// The volume assumption is stated, not hidden: by default every dish sells
// as many as it did. A guess at how many fewer would sell at a higher price
// (an elasticity) can be given as one percentage for the changed dishes;
// the result says which assumption it ran on. Nothing here is a forecast.
//
// Rounding goes up to the step (a 12.30 dish at +5 % is 12.915, which at a
// 0.50 step is 13.00), because a price ending in .915 is not one a menu
// prints, and rounding down would quietly undo part of the change.
//
// Decimal throughout (AGENTS.md 3).
// ---------------------------------------------------------------------------

import Decimal from "decimal.js";

export type PriceRule =
  | { kind: "PERCENT"; percent: number }
  | { kind: "AMOUNT"; amount: string }
  | { kind: "TARGET_FOOD_COST"; percent: number };

export interface WhatIfDish {
  id: string;
  name: string;
  price: Decimal.Value;
  cost: Decimal.Value;
  unitsSold: number;
}

export interface WhatIfOptions {
  /** Round new prices up to a multiple of this; null or 0 leaves them as computed. */
  roundTo?: Decimal.Value | null;
  /** Change in units sold for the dishes whose price moved, as a percentage (-10 = a tenth fewer). */
  volumeChangePercent?: number;
}

export interface WhatIfLine {
  id: string;
  name: string;
  changed: boolean;
  oldPrice: Decimal;
  newPrice: Decimal;
  cost: Decimal;
  oldFoodCostPercent: number | null;
  newFoodCostPercent: number | null;
  oldUnits: number;
  newUnits: number;
  oldContribution: Decimal;
  newContribution: Decimal;
  /** Why the rule did not apply, when it did not. */
  skipped: string | null;
}

export interface WhatIf {
  lines: WhatIfLine[];
  oldRevenue: Decimal;
  newRevenue: Decimal;
  oldContribution: Decimal;
  newContribution: Decimal;
  oldFoodCostPercent: number | null;
  newFoodCostPercent: number | null;
  assumption: string;
}

function roundUp(v: Decimal, step: Decimal.Value | null | undefined): Decimal {
  if (step === null || step === undefined) return v.toDecimalPlaces(2);
  const s = new Decimal(step);
  if (s.lte(0)) return v.toDecimalPlaces(2);
  return v.dividedBy(s).ceil().times(s);
}

function fc(cost: Decimal, price: Decimal): number | null {
  return price.gt(0) ? cost.dividedBy(price).times(100).toDecimalPlaces(1).toNumber() : null;
}

export function priceWhatIf(dishes: WhatIfDish[], chosen: Set<string>, rule: PriceRule, opts: WhatIfOptions = {}): WhatIf {
  const vol = opts.volumeChangePercent ?? 0;
  const lines: WhatIfLine[] = dishes.map((d) => {
    const oldPrice = new Decimal(d.price);
    const cost = new Decimal(d.cost);
    let newPrice = oldPrice;
    let skipped: string | null = null;
    if (chosen.has(d.id)) {
      if (rule.kind === "PERCENT") newPrice = oldPrice.times(new Decimal(100).plus(rule.percent)).dividedBy(100);
      else if (rule.kind === "AMOUNT") newPrice = oldPrice.plus(rule.amount);
      else if (!(rule.percent > 0 && rule.percent < 100)) skipped = "target food cost must be between 0 and 100 %";
      else if (cost.lte(0)) skipped = "no cost, so no price gives a food cost";
      else newPrice = cost.times(100).dividedBy(rule.percent);
      if (!skipped) newPrice = roundUp(newPrice, opts.roundTo);
      if (!skipped && newPrice.lte(0)) { skipped = "the rule would make it free or negative"; newPrice = oldPrice; }
    }
    const changed = !newPrice.eq(oldPrice);
    const newUnits = changed ? Math.max(0, d.unitsSold * (1 + vol / 100)) : d.unitsSold;
    return {
      id: d.id, name: d.name, changed, oldPrice, newPrice, cost,
      oldFoodCostPercent: fc(cost, oldPrice), newFoodCostPercent: fc(cost, newPrice),
      oldUnits: d.unitsSold, newUnits,
      oldContribution: oldPrice.minus(cost).times(d.unitsSold),
      newContribution: newPrice.minus(cost).times(newUnits),
      skipped,
    };
  });
  const sum = (f: (l: WhatIfLine) => Decimal) => lines.reduce((a, l) => a.plus(f(l)), new Decimal(0));
  const oldRevenue = sum((l) => l.oldPrice.times(l.oldUnits));
  const newRevenue = sum((l) => l.newPrice.times(l.newUnits));
  const oldCost = sum((l) => l.cost.times(l.oldUnits));
  const newCost = sum((l) => l.cost.times(l.newUnits));
  return {
    lines,
    oldRevenue, newRevenue,
    oldContribution: oldRevenue.minus(oldCost),
    newContribution: newRevenue.minus(newCost),
    oldFoodCostPercent: fc(oldCost, oldRevenue),
    newFoodCostPercent: fc(newCost, newRevenue),
    assumption: vol === 0
      ? "Every dish is assumed to sell as many as it did."
      : `Dishes whose price changed are assumed to sell ${Math.abs(vol)} % ${vol < 0 ? "fewer" : "more"}; the rest as many as they did.`,
  };
}
