// AST-007 + AST-008: what each asset has cost, and its depreciation inputs (0239).
import { requireSupabase } from "@/lib/supabase";
import type { DepreciationMethod } from "@/engine/asset-lifecycle";
import { fail } from "./_shared";

export interface WholeLifeRow {
  assetId: string; code: string; name: string; category: string; status: string;
  commissionedOn: string | null; ageYears: number | null;
  /** Months; the category's default where the asset has none of its own (0273). */
  lifeMonths: number | null; lifeIsDefault: boolean; method: DepreciationMethod; rate: number | null;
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
    lifeMonths: r.useful_life_months ?? null, lifeIsDefault: !!r.life_is_default, method: (r.depreciation_method ?? "STRAIGHT_LINE") as DepreciationMethod,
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
  lifeMonths: number; residualValue: string; method: DepreciationMethod; rate: number | null;
}

export async function saveDepreciation(assetId: string, s: DepreciationSettings): Promise<void> {
  // Update, not upsert: a row without a purchase cost has nothing to
  // depreciate, and an upsert would make one.
  const { data, error } = await requireSupabase().from("asset_costs").update({
    useful_life_months: s.lifeMonths, residual_value: s.residualValue,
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

// 0273: each venue's default life, residual and method per asset category.
export interface DepreciationDefault {
  id: string; category: string; lifeMonths: number; residualPercent: string; method: DepreciationMethod;
  updatedByEmail: string | null; updatedAt: string;
}

export async function fetchDepreciationDefaults(): Promise<DepreciationDefault[]> {
  const { data, error } = await requireSupabase().from("asset_depreciation_defaults").select("*").order("category");
  if (error) fail("fetchDepreciationDefaults", error);
  return ((data ?? []) as any[]).map((r) => ({
    id: r.id, category: r.category, lifeMonths: Number(r.useful_life_months), residualPercent: String(r.residual_percent),
    method: r.depreciation_method as DepreciationMethod, updatedByEmail: r.updated_by_email ?? null, updatedAt: r.updated_at,
  }));
}

export async function saveDepreciationDefault(id: string, lifeMonths: number, residualPercent: string, method: DepreciationMethod): Promise<void> {
  const { data, error } = await requireSupabase().from("asset_depreciation_defaults")
    .update({ useful_life_months: lifeMonths, residual_percent: residualPercent, depreciation_method: method })
    .eq("id", id).select("id");
  if (error) fail("saveDepreciationDefault", error);
  if (!data || data.length === 0) throw new Error("Nothing was saved: changing defaults needs write access to Costs.");
}

// 0273: every disposal request in the venue, in every state, with the
// figures frozen at approval. Money is null, not 0, without Costs.
export interface DisposalHistoryRow {
  id: string; assetId: string; assetCode: string | null; assetName: string; assetCategory: string | null;
  method: DisposalMethod; reason: string; status: AssetDisposal["status"];
  requestedByEmail: string; requestedAt: string;
  decidedByEmail: string | null; decidedAt: string | null; decisionNote: string | null;
  valuesShown: boolean;
  purchaseCost: string | null; residualValue: string | null; lifeMonths: number | null;
  depreciationMethod: DepreciationMethod | null; rate: number | null; commissionedOn: string | null;
  proceeds: string | null; disposedOn: string | null;
  corrections: number;
}

export async function fetchDisposalHistory(): Promise<DisposalHistoryRow[]> {
  const { data, error } = await requireSupabase().from("asset_disposal_history").select("*")
    .order("requested_at", { ascending: false });
  if (error) fail("fetchDisposalHistory", error);
  return ((data ?? []) as any[]).map((r) => ({
    id: r.id, assetId: r.asset_id, assetCode: r.asset_code ?? null, assetName: r.asset_name, assetCategory: r.asset_category ?? null,
    method: r.method, reason: r.reason, status: r.status,
    requestedByEmail: r.requested_by_email, requestedAt: r.requested_at,
    decidedByEmail: r.decided_by_email ?? null, decidedAt: r.decided_at ?? null, decisionNote: r.decision_note ?? null,
    valuesShown: !!r.values_shown,
    purchaseCost: str(r.purchase_cost), residualValue: str(r.residual_value),
    lifeMonths: r.useful_life_months ?? null, depreciationMethod: r.depreciation_method ?? null,
    rate: r.depreciation_rate == null ? null : Number(r.depreciation_rate),
    commissionedOn: r.commissioned_on ?? null, proceeds: str(r.proceeds), disposedOn: r.disposed_on ?? null,
    corrections: Number(r.corrections ?? 0),
  }));
}

// Yves's standing rule: the frozen figures are corrected by the executive
// chef with a reason, and the old ones kept (0273). The screen corrects what
// it fetched and when; the other figures are sent back as they were.
export async function correctAssetDisposal(r: DisposalHistoryRow, proceeds: string, disposedOn: string, reason: string): Promise<void> {
  const { error } = await requireSupabase().rpc("correct_asset_disposal", {
    p_disposal: r.id, p_purchase_cost: r.purchaseCost, p_residual_value: r.residualValue,
    p_useful_life_months: r.lifeMonths, p_depreciation_method: r.depreciationMethod, p_depreciation_rate: r.rate,
    p_commissioned_on: r.commissionedOn, p_proceeds: proceeds, p_disposed_on: disposedOn, p_reason: reason,
  });
  if (error) fail("correctAssetDisposal", error);
}
