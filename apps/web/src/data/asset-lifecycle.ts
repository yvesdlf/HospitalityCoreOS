// AST-007 + AST-008: what each asset has cost, and its depreciation inputs (0239).
import { requireSupabase } from "@/lib/supabase";
import type { DepreciationMethod } from "@/engine/asset-lifecycle";
import { fail } from "./_shared";

export interface WholeLifeRow {
  assetId: string; code: string; name: string; category: string; status: string;
  commissionedOn: string | null; ageYears: number | null;
  lifeYears: number | null; method: DepreciationMethod; rate: number | null;
  jobs: number; labourHours: number;
  costsShown: boolean; repairsShown: boolean;
  /** Money stays a string to the sum. Null when hidden from this reader. */
  purchaseCost: string | null; residualValue: string | null;
  repairsCost: string | null; repairsCostYear: string | null;
  energyCost: string | null; energyCostYear: string | null;
  energyUnpriced: boolean;
}

const str = (v: unknown) => (v === null || v === undefined ? null : String(v));

export async function fetchWholeLifeCosts(): Promise<WholeLifeRow[]> {
  const { data, error } = await requireSupabase().from("asset_whole_life_cost").select("*").order("code");
  if (error) fail("fetchWholeLifeCosts", error);
  return ((data ?? []) as any[]).map((r) => ({
    assetId: r.asset_id, code: r.code, name: r.name, category: r.category, status: r.status,
    commissionedOn: r.commissioned_on ?? null, ageYears: r.age_years === null ? null : Number(r.age_years),
    lifeYears: r.useful_life_years ?? null, method: (r.depreciation_method ?? "STRAIGHT_LINE") as DepreciationMethod,
    rate: r.depreciation_rate === null || r.depreciation_rate === undefined ? null : Number(r.depreciation_rate),
    jobs: Number(r.jobs), labourHours: Number(r.labour_hours),
    costsShown: !!r.costs_shown, repairsShown: !!r.repairs_shown,
    purchaseCost: str(r.purchase_cost), residualValue: str(r.residual_value),
    repairsCost: str(r.repairs_cost), repairsCostYear: str(r.repairs_cost_year),
    energyCost: str(r.energy_cost), energyCostYear: str(r.energy_cost_year),
    energyUnpriced: !!r.energy_unpriced,
  }));
}

export interface DepreciationSettings {
  lifeYears: number; residualValue: string; method: DepreciationMethod; rate: number | null;
}

export async function saveDepreciation(assetId: string, s: DepreciationSettings): Promise<void> {
  // Update, not upsert: a row without a purchase cost has nothing to
  // depreciate, and an upsert would make one.
  const { data, error } = await requireSupabase().from("asset_costs").update({
    useful_life_years: s.lifeYears, residual_value: s.residualValue,
    depreciation_method: s.method, depreciation_rate: s.method === "DECLINING_BALANCE" ? s.rate : null,
  }).eq("asset_id", assetId).select("asset_id");
  if (error) fail("saveDepreciation", error);
  if (!data || data.length === 0) {
    throw new Error("Nothing was saved: the asset has no purchase cost, or you cannot change costs.");
  }
}

// AST-010: disposal is asked for with a reason and decided by somebody else
// who may write Costs (0240). What it fetched is entered by the approver.
export type DisposalMethod = "SOLD" | "SCRAPPED" | "DONATED" | "RETURNED" | "LOST" | "STOLEN";
export const DISPOSAL_METHODS: Record<DisposalMethod, string> = {
  SOLD: "Sold", SCRAPPED: "Scrapped", DONATED: "Donated", RETURNED: "Returned to supplier", LOST: "Lost", STOLEN: "Stolen",
};

export interface AssetDisposal {
  id: string; assetId: string; method: DisposalMethod; reason: string;
  status: "REQUESTED" | "APPROVED" | "REJECTED" | "CANCELLED";
  requestedBy: string; requestedByEmail: string; requestedAt: string;
  decidedByEmail: string | null; decidedAt: string | null; decisionNote: string | null;
}

export async function fetchAssetDisposals(assetId: string): Promise<AssetDisposal[]> {
  const { data, error } = await requireSupabase().from("asset_disposals").select("*")
    .eq("asset_id", assetId).order("requested_at", { ascending: false });
  if (error) fail("fetchAssetDisposals", error);
  return ((data ?? []) as any[]).map((r) => ({
    id: r.id, assetId: r.asset_id, method: r.method, reason: r.reason, status: r.status,
    requestedBy: r.requested_by, requestedByEmail: r.requested_by_email, requestedAt: r.requested_at,
    decidedByEmail: r.decided_by_email ?? null, decidedAt: r.decided_at ?? null, decisionNote: r.decision_note ?? null,
  }));
}

export async function requestAssetDisposal(assetId: string, method: DisposalMethod, reason: string): Promise<void> {
  const { error } = await requireSupabase().rpc("request_asset_disposal", { p_asset: assetId, p_method: method, p_reason: reason });
  if (error) fail("requestAssetDisposal", error);
}

export async function decideAssetDisposal(id: string, approve: boolean, proceeds: string | null, note: string | null): Promise<void> {
  const { error } = await requireSupabase().rpc("decide_asset_disposal", {
    p_disposal: id, p_approve: approve, p_proceeds: proceeds, p_note: note,
  });
  if (error) fail("decideAssetDisposal", error);
}

export async function cancelAssetDisposal(id: string): Promise<void> {
  const { error } = await requireSupabase().rpc("cancel_asset_disposal", { p_disposal: id });
  if (error) fail("cancelAssetDisposal", error);
}
