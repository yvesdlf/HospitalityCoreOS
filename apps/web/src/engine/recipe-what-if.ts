// ---------------------------------------------------------------------------
// RCP-007: what a recipe would cost with another price or another ingredient
// ---------------------------------------------------------------------------
// Works on a copy of the lines and returns figures; nothing is saved, so the
// live recipe, its approval and its version are untouched. A buyer asking
// "what if turbot goes to 45" or "what if we used brill" gets the answer
// without a draft version anybody has to clean up.
//
// A substitute is costed with its own trim (refPercent) at the same nett
// quantity: the dish needs the same usable amount, and a fish with more
// waste needs more bought. A substitute measured in another unit is refused
// rather than converted on a guess: 200 g of one thing is not 200 ml of
// another.
//
// Decimal throughout (AGENTS.md 3), the same functions the recipe card uses,
// so the "before" column always equals the card.
// ---------------------------------------------------------------------------

import Decimal from "decimal.js";
import {
  calculateContributionMargin, calculateFoodCostPercent, calculateLineCost, calculateRecipeTotalCost,
  calculateTotalCog, toDecimal,
} from "./cost-engine";

export interface WhatIfLine {
  id: string; name: string; productId: string | null;
  nettQty: Decimal.Value; nettUnit: string; refPercent: Decimal.Value; costPerUnit: Decimal.Value;
}

export interface Substitute { productId: string; name: string; unit: string; refPercent: Decimal.Value; costPerUnit: Decimal.Value }

export interface WhatIfChanges {
  /** Line id → a new gross cost per unit. */
  prices?: Record<string, Decimal.Value>;
  /** Line id → another ingredient. Applied before a price, which then prices the substitute. */
  substitutes?: Record<string, Substitute>;
}

export interface WhatIfLineResult {
  id: string; name: string; changed: boolean;
  before: string; after: string;
  /** Why a change asked for was not applied. */
  refused?: string;
}

export interface RecipeWhatIf {
  lines: WhatIfLineResult[];
  cogBefore: string; cogAfter: string;
  foodCostBefore: string | null; foodCostAfter: string | null;
  marginBefore: string | null; marginAfter: string | null;
}

export function recipeWhatIf(
  lines: WhatIfLine[], changes: WhatIfChanges,
  costs: { wastePercent: Decimal.Value; inflationPercent: Decimal.Value; menuPrice: Decimal.Value | null },
): RecipeWhatIf {
  const out: WhatIfLineResult[] = [];
  const beforeCosts: { lineCost: Decimal }[] = [];
  const afterCosts: { lineCost: Decimal }[] = [];
  for (const l of lines) {
    const before = calculateLineCost(l.nettQty, l.refPercent, l.costPerUnit).lineCost;
    let ref = l.refPercent, cost = l.costPerUnit, name = l.name, refused: string | undefined, changed = false;
    const sub = changes.substitutes?.[l.id];
    if (sub) {
      if (sub.unit.trim().toLowerCase() !== l.nettUnit.trim().toLowerCase()) {
        refused = `${sub.name} is measured in ${sub.unit}, the line in ${l.nettUnit}`;
      } else {
        ref = sub.refPercent; cost = sub.costPerUnit; name = `${sub.name} (for ${l.name})`; changed = true;
      }
    }
    const price = changes.prices?.[l.id];
    if (price !== undefined && price !== "" && !refused) {
      if (toDecimal(price).isNegative()) refused = "a price cannot be negative";
      else { cost = price; changed = true; }
    }
    const after = calculateLineCost(l.nettQty, ref, cost).lineCost;
    beforeCosts.push({ lineCost: before });
    afterCosts.push({ lineCost: after });
    out.push({ id: l.id, name, changed, before: before.toFixed(2), after: after.toFixed(2), ...(refused ? { refused } : {}) });
  }
  const cog = (xs: { lineCost: Decimal }[]) =>
    calculateTotalCog(calculateRecipeTotalCost(xs), costs.wastePercent, costs.inflationPercent);
  const cb = cog(beforeCosts), ca = cog(afterCosts);
  const priced = costs.menuPrice !== null && toDecimal(costs.menuPrice).gt(0);
  return {
    lines: out,
    cogBefore: cb.toFixed(2), cogAfter: ca.toFixed(2),
    foodCostBefore: priced ? calculateFoodCostPercent(cb, costs.menuPrice!).toFixed(1) : null,
    foodCostAfter: priced ? calculateFoodCostPercent(ca, costs.menuPrice!).toFixed(1) : null,
    marginBefore: priced ? calculateContributionMargin(costs.menuPrice!, cb).toFixed(2) : null,
    marginAfter: priced ? calculateContributionMargin(costs.menuPrice!, ca).toFixed(2) : null,
  };
}
