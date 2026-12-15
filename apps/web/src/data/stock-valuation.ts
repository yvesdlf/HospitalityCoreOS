// INV-007: stock valued at the end of a day, where the venue is (0230).
import { requireSupabase } from "@/lib/supabase";
import { fail } from "./_shared";

export interface ValuationLine {
  productId: string;
  productName: string;
  category: string | null;
  unit: string | null;
  onHand: number | null;
  /** Null when the caller cannot read costs, or nothing costed came in. */
  averageCost: string | null;
  value: string | null;
  problem: string | null;
}

export async function fetchStockValuation(orgId: string, date: string): Promise<ValuationLine[]> {
  const { data, error } = await requireSupabase().rpc("stock_valuation_on", { p_org: orgId, p_date: date });
  if (error) fail("fetchStockValuation", error);
  // Money stays a string from the database to the sum (decimal.js there).
  return ((data ?? []) as any[]).map((r) => ({
    productId: r.product_id,
    productName: r.product_name,
    category: r.category ?? null,
    unit: r.unit ?? null,
    onHand: r.on_hand === null ? null : Number(r.on_hand),
    averageCost: r.average_cost === null ? null : String(r.average_cost),
    value: r.value === null ? null : String(r.value),
    problem: r.problem ?? null,
  }));
}
