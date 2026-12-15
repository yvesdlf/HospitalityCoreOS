// AST-009: the spare parts an asset needs, and their stock (0242).
import { requireSupabase } from "@/lib/supabase";
import { fail } from "./_shared";

export interface SparePart {
  id: string; productId: string; productName: string; unit: string | null;
  minQty: number | null; note: string | null;
  /** Null when the reader cannot read Inventory: not known, not none. */
  onHand: number | null;
  toOrder: number | null;
}

export async function fetchSpareParts(assetId: string): Promise<SparePart[]> {
  const { data, error } = await requireSupabase().from("asset_spare_part_stock").select("*")
    .eq("asset_id", assetId).order("product_name");
  if (error) fail("fetchSpareParts", error);
  const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  return ((data ?? []) as any[]).map((r) => ({
    id: r.id, productId: r.product_id, productName: r.product_name, unit: r.unit ?? null,
    minQty: num(r.min_qty), note: r.note ?? null, onHand: num(r.on_hand), toOrder: num(r.to_order),
  }));
}

export async function fetchPartCandidates(): Promise<{ id: string; name: string }[]> {
  const { data, error } = await requireSupabase().from("products").select("id, name")
    .eq("status", "ACTIVE").order("name").limit(2000);
  if (error) fail("fetchPartCandidates", error);
  return (data ?? []) as { id: string; name: string }[];
}

export async function linkSparePart(assetId: string, productId: string, minQty: number | null): Promise<void> {
  const { error } = await requireSupabase().from("asset_spare_parts").insert({ asset_id: assetId, product_id: productId, min_qty: minQty });
  if (error) fail("linkSparePart", error);
}

export async function unlinkSparePart(id: string): Promise<void> {
  const { error } = await requireSupabase().from("asset_spare_parts").delete().eq("id", id);
  if (error) fail("unlinkSparePart", error);
}

/** Last known gross price per unit, where the reader may see costs; null otherwise. */
export async function fetchPartPrices(productIds: string[]): Promise<Map<string, string>> {
  if (productIds.length === 0) return new Map();
  const { data, error } = await requireSupabase().from("product_costs").select("product_id, gross_price_per_unit").in("product_id", productIds);
  if (error) fail("fetchPartPrices", error);
  return new Map(((data ?? []) as any[]).filter((r) => r.gross_price_per_unit !== null)
    .map((r) => [r.product_id, String(r.gross_price_per_unit)]));
}
