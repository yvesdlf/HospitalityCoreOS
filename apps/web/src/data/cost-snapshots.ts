// Daily cost snapshots and comparing any two (CST-007, 0197). The snapshot
// is the database's and never changes; nothing here edits one.
import { requireSupabase } from "@/lib/supabase";
import { fail } from "./_shared";

export interface CostSnapshot { id: string; takenOn: string; takenAt: string; takenBy: string }

export interface CostComparisonRow {
  itemType: "product" | "preparation" | "dish"; itemId: string; name: string;
  costFrom: number | null; costTo: number | null; change: number | null; changePercent: number | null;
  foodCostFrom: number | null; foodCostTo: number | null;
  inFrom: boolean; inTo: boolean;
}

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export async function fetchCostSnapshots(): Promise<CostSnapshot[]> {
  const { data, error } = await requireSupabase().from("cost_snapshots")
    .select("id, taken_on, taken_at, taken_by").order("taken_on", { ascending: false }).limit(400);
  if (error) fail("fetchCostSnapshots", error);
  return (data ?? []).map((r: any) => ({ id: r.id, takenOn: r.taken_on, takenAt: r.taken_at, takenBy: r.taken_by }));
}

export async function takeCostSnapshotNow(): Promise<string> {
  const db = requireSupabase();
  const { data: org, error: oErr } = await db.rpc("auth_default_org_id");
  if (oErr) fail("takeCostSnapshotNow (venue)", oErr);
  const { data, error } = await db.rpc("take_cost_snapshot", { p_org: org });
  if (error) fail("takeCostSnapshotNow", error);
  return data as string;
}

export async function compareCostSnapshots(from: string, to: string): Promise<CostComparisonRow[]> {
  const { data, error } = await requireSupabase().rpc("compare_cost_snapshots", { p_from: from, p_to: to });
  if (error) fail("compareCostSnapshots", error);
  return (data ?? []).map((r: any) => ({
    itemType: r.item_type, itemId: r.item_id, name: r.name,
    costFrom: num(r.cost_from), costTo: num(r.cost_to), change: num(r.change), changePercent: num(r.change_percent),
    foodCostFrom: num(r.food_cost_from), foodCostTo: num(r.food_cost_to),
    inFrom: Boolean(r.in_from), inTo: Boolean(r.in_to),
  }));
}
