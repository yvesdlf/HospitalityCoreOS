// ---------------------------------------------------------------------------
// What a delivery leaves owed (PUR-003)
// ---------------------------------------------------------------------------
// Against what was still outstanding on the order line: only accepted goods
// settle it, because rejected goods went back on the van. Subtracted in
// decimal, so 4 - 2.87 reads 1.13 and not 1.1299999999999999.
// ---------------------------------------------------------------------------
import { toDecimal } from "./cost-engine";

export type ReceivingVariance =
  | { kind: "EXACT"; amount: 0 }
  | { kind: "SHORT"; amount: number }
  | { kind: "OVER"; amount: number };

export function receivingVariance(outstanding: number, received: number, rejected: number): ReceivingVariance {
  const accepted = toDecimal(received).minus(rejected);
  const gap = toDecimal(outstanding).minus(accepted).toDecimalPlaces(4);
  if (gap.isZero()) return { kind: "EXACT", amount: 0 };
  return gap.isPositive()
    ? { kind: "SHORT", amount: gap.toNumber() }
    : { kind: "OVER", amount: gap.negated().toNumber() };
}
