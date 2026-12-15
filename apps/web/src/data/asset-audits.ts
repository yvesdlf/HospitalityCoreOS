// AST-011: the annual asset walk-round (0241). Every change goes through a
// function that checks the audit is open and the caller may write Maintenance.
import { requireSupabase } from "@/lib/supabase";
import type { AuditLine, AuditResult } from "@/engine/asset-audit";
import { fail } from "./_shared";

export interface AssetAudit {
  id: string; title: string; status: "OPEN" | "CLOSED";
  startedByEmail: string; startedAt: string; closedByEmail: string | null; closedAt: string | null;
}

export interface AuditSheetLine extends AuditLine {
  code: string | null;
  checkedByEmail: string | null;
}

export async function fetchAssetAudits(): Promise<AssetAudit[]> {
  const { data, error } = await requireSupabase().from("asset_audits").select("*").order("started_at", { ascending: false });
  if (error) fail("fetchAssetAudits", error);
  return ((data ?? []) as any[]).map((r) => ({
    id: r.id, title: r.title, status: r.status, startedByEmail: r.started_by_email, startedAt: r.started_at,
    closedByEmail: r.closed_by_email ?? null, closedAt: r.closed_at ?? null,
  }));
}

export async function fetchAuditLines(auditId: string): Promise<AuditSheetLine[]> {
  const { data, error } = await requireSupabase().from("asset_audit_lines")
    .select("id, asset_id, description, result, note, checked_by_email, asset:assets(code, name), expected:locations!asset_audit_lines_expected_location_id_fkey(name), found:locations!asset_audit_lines_found_location_id_fkey(name)")
    .eq("audit_id", auditId);
  if (error) fail("fetchAuditLines", error);
  return ((data ?? []) as any[]).map((r) => ({
    id: r.id, assetId: r.asset_id ?? null, code: r.asset?.code ?? null,
    label: r.asset?.name ?? r.description ?? "",
    expectedLocation: r.expected?.name ?? null, foundLocation: r.found?.name ?? null,
    result: (r.result ?? null) as AuditResult | null, note: r.note ?? null, checkedByEmail: r.checked_by_email ?? null,
  })).sort((a, b) => (a.code ?? "~").localeCompare(b.code ?? "~") || a.label.localeCompare(b.label));
}

export async function startAssetAudit(orgId: string, title: string): Promise<void> {
  const { error } = await requireSupabase().rpc("start_asset_audit", { p_org: orgId, p_title: title });
  if (error) fail("startAssetAudit", error);
}

export async function recordAssetCheck(lineId: string, result: "FOUND" | "FOUND_ELSEWHERE" | "MISSING", foundLocation: string | null, note: string | null): Promise<void> {
  const { error } = await requireSupabase().rpc("record_asset_check", {
    p_line: lineId, p_result: result, p_found_location: foundLocation, p_note: note,
  });
  if (error) fail("recordAssetCheck", error);
}

export async function recordUnregisteredFind(auditId: string, description: string, location: string | null): Promise<void> {
  const { error } = await requireSupabase().rpc("record_unregistered_find", {
    p_audit: auditId, p_description: description, p_location: location, p_note: null,
  });
  if (error) fail("recordUnregisteredFind", error);
}

export async function closeAssetAudit(auditId: string): Promise<void> {
  const { error } = await requireSupabase().rpc("close_asset_audit", { p_audit: auditId });
  if (error) fail("closeAssetAudit", error);
}
