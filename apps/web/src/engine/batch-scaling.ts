// ---------------------------------------------------------------------------
// A preparation scaled to the batch a cook is about to make
// ---------------------------------------------------------------------------
// SRF-003. A prep sheet printed the recipe's own batch. A cook who needs
// 3 kg of a stock written for 1 l did the arithmetic on the back of the
// sheet, line by line, which is where a 10x error gets made. The scale is
// either a multiplier ("twice the recipe") or a quantity to make ("3 kg"),
// and a quantity in another unit of the same dimension is converted first.
//
// Quantities to three decimals, as production.ts does: a kitchen scale does
// not read finer. Money is decimal, scaled from the recipe's own figures, so
// a doubled batch costs exactly twice the batch and not a re-rounded sum.
// ---------------------------------------------------------------------------

import Decimal from "decimal.js";
import type { SubRecipe } from "@ccos/shared";
import { toDecimal } from "./cost-engine";
import { convertQuantity, unresolvedMessage } from "./unit-conversion";

export type ScaleRequest =
  | { multiplier: Decimal.Value }
  | { make: Decimal.Value; unit: string };

export type ScaleResult =
  | { ok: true; factor: Decimal; scaled: SubRecipe }
  | { ok: false; reason: string };

const qty = (n: Decimal) => n.toDecimalPlaces(3, Decimal.ROUND_HALF_UP).toNumber();

export function scaleSubRecipe(sub: SubRecipe, request: ScaleRequest): ScaleResult {
  let factor: Decimal;
  if ("multiplier" in request) {
    factor = toDecimal(request.multiplier);
  } else {
    const batch = toDecimal(sub.batchYield.qty);
    if (batch.lte(0)) return { ok: false, reason: "This preparation has no batch yield to scale from." };
    // The amount wanted, in the batch's own unit.
    const wanted = convertQuantity(toDecimal(request.make), request.unit, sub.batchYield.unit);
    if (!wanted.ok || !wanted.quantity) {
      return {
        ok: false,
        reason: wanted.ok
          ? "That quantity cannot be read."
          : `The batch is measured in ${sub.batchYield.unit}: ${unresolvedMessage(wanted)}`,
      };
    }
    factor = wanted.quantity.dividedBy(batch);
  }
  if (!factor.isFinite() || factor.lte(0)) {
    return { ok: false, reason: "Scale by more than zero." };
  }

  return {
    ok: true,
    factor,
    scaled: {
      ...sub,
      batchYield: { ...sub.batchYield, qty: qty(toDecimal(sub.batchYield.qty).times(factor)) },
      ingredientLines: sub.ingredientLines.map((l) => ({
        ...l,
        nettQty: qty(toDecimal(l.nettQty).times(factor)),
        grossQty: qty(toDecimal(l.grossQty).times(factor)),
        lineCost: toDecimal(l.lineCost).times(factor).toFixed(2),
      })),
      totalCost: toDecimal(sub.totalCost).times(factor).toFixed(2),
      // Cost per unit does not change with the size of the batch.
    },
  };
}
