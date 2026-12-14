// ---------------------------------------------------------------------------
// PUR-005: how much to order, in what the supplier actually sells
// ---------------------------------------------------------------------------
// Shortfall to par is what the kitchen needs. A supplier sells whole packs,
// and often not fewer than some number of them. Ordering 3.2 kg from a
// supplier of 5 kg boxes is an order they will round, or refuse, on the
// phone; the system should do it in writing first.
//
// Rules:
//   whole packs: the shortfall is rounded up to the next whole pack;
//   minimum order: counted in packs (how suppliers state it: "minimum two
//     cases"); fewer packs than that are raised to the minimum;
//   a pack in a unit the line cannot be converted to (a "box" against grams,
//     with no conversion recorded) is not guessed at: the shortfall is kept
//     as it is, and the line says why.
// Quantities are decimals throughout (AGENTS §3).
// ---------------------------------------------------------------------------

import { Decimal } from "decimal.js";
import { convertQuantity, type ProductConversion } from "./cost-engine";

export interface PackTerms {
  packQty: number | null;
  packUnit: string | null;
  /** In packs. */
  minimumPacks: number | null;
}

export interface ReorderLine {
  /** In the line's own unit. */
  quantity: string;
  packs: number | null;
  /** Why the quantity is not the plain shortfall, or why packs were not applied. */
  note: string | null;
}

export function reorderQuantity(
  shortfall: Decimal.Value,
  unit: string,
  terms: PackTerms | null,
  conversions: ProductConversion[] = [],
): ReorderLine {
  const need = Decimal.max(new Decimal(shortfall), 0);
  // Nothing short is nothing to order; a minimum applies to an order, not to its absence.
  if (need.isZero()) return { quantity: "0", packs: terms?.packQty ? 0 : null, note: null };
  if (!terms || !terms.packQty || terms.packQty <= 0) {
    return { quantity: need.toString(), packs: null, note: null };
  }
  const per = convertQuantity(terms.packQty, terms.packUnit ?? unit, unit, { conversions });
  if (!per.ok || !per.quantity || per.quantity.lte(0)) {
    return {
      quantity: need.toString(),
      packs: null,
      note: `Pack of ${terms.packQty} ${terms.packUnit ?? ""} cannot be converted to ${unit}; check the quantity by hand.`.replace(/\s+/g, " "),
    };
  }
  let packs = need.dividedBy(per.quantity).ceil().toNumber();
  const notes: string[] = [];
  if (!need.dividedBy(per.quantity).isInteger()) notes.push(`rounded up to whole packs of ${terms.packQty} ${terms.packUnit ?? unit}`);
  const min = terms.minimumPacks ?? 0;
  if (min > 0 && packs < min) {
    packs = Math.ceil(min);
    notes.push(`raised to the supplier's minimum of ${min} pack${min === 1 ? "" : "s"}`);
  }
  return {
    quantity: per.quantity.times(packs).toString(),
    packs,
    note: notes.length ? notes.join("; ") : null,
  };
}
