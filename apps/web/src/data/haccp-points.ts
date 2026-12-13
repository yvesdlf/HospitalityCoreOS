// Monitoring points and the country limit templates they start from
// (HAC-001, 0190). Who may write, and that a limit is in order, is the
// database's; a refused write here is reported, never shown as saved.
import { requireSupabase } from "@/lib/supabase";
import { fail } from "./_shared";

export type PointKind = "CHILLER" | "FREEZER" | "HOT_HOLDING" | "COOKING" | "REHEATING";

export interface LimitTemplate {
  countryCode: string; kind: PointKind; label: string;
  minC: number | null; maxC: number | null; source: string;
}

export interface HaccpPoint {
  id: string; name: string; kind: PointKind;
  minC: number | null; maxC: number | null;
  assetId: string | null; templateCountry: string | null; active: boolean;
}

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export async function fetchLimitTemplates(): Promise<LimitTemplate[]> {
  const { data, error } = await requireSupabase().from("haccp_limit_templates").select("*");
  if (error) fail("fetchLimitTemplates", error);
  return (data ?? []).map((r: any) => ({
    countryCode: r.country_code, kind: r.kind, label: r.label,
    minC: num(r.min_c), maxC: num(r.max_c), source: r.source,
  }));
}

export async function fetchHaccpPoints(): Promise<HaccpPoint[]> {
  const { data, error } = await requireSupabase().from("haccp_points").select("*").order("kind").order("name");
  if (error) fail("fetchHaccpPoints", error);
  return (data ?? []).map((r: any) => ({
    id: r.id, name: r.name, kind: r.kind, minC: num(r.min_c), maxC: num(r.max_c),
    assetId: r.asset_id ?? null, templateCountry: r.template_country ?? null, active: Boolean(r.active),
  }));
}

export async function fetchEquipment(): Promise<{ id: string; name: string }[]> {
  // Read under the maintenance grid: somebody without it sees no equipment
  // to choose from, rather than an error.
  const { data, error } = await requireSupabase().from("assets").select("id, name").neq("status", "DISPOSED").order("name");
  if (error) return [];
  return (data ?? []) as { id: string; name: string }[];
}

async function orgId(): Promise<string> {
  const { data, error } = await requireSupabase().rpc("auth_default_org_id");
  if (error) fail("haccpPoints/org", error);
  return data as string;
}

export async function adoptLimitTemplate(country: string): Promise<number> {
  const { data, error } = await requireSupabase().rpc("adopt_haccp_limit_template", { p_org: await orgId(), p_country: country });
  if (error) fail("adoptLimitTemplate", error);
  return Number(data ?? 0);
}

export async function saveHaccpPoint(id: string, patch: Partial<{ name: string; min_c: number | null; max_c: number | null; asset_id: string | null; active: boolean }>): Promise<void> {
  const { data, error } = await requireSupabase().from("haccp_points").update(patch).eq("id", id).select("id");
  if (error) fail("saveHaccpPoint", error);
  if (!data || data.length === 0) throw new Error("Not saved: you may not change hygiene records here.");
}

export async function addHaccpPoint(input: { name: string; kind: PointKind; minC: number | null; maxC: number | null }): Promise<void> {
  const { error } = await requireSupabase().from("haccp_points").insert({
    name: input.name, kind: input.kind, min_c: input.minC, max_c: input.maxC,
  });
  if (error) fail("addHaccpPoint", error);
}

/** The venue's country, as the template code adopting would use. */
export async function fetchVenueTemplateCountry(): Promise<string> {
  const { data, error } = await requireSupabase().from("organizations").select("country_code").eq("id", await orgId()).single();
  if (error) return "EU";
  const c = String((data as any)?.country_code ?? "EU").toUpperCase();
  return c === "UK" ? "GB" : ["EU", "GB", "US"].includes(c) ? c : "EU";
}
