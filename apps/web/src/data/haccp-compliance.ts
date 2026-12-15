// HAC-008: share of HACCP checks done on time, by period and place (0243).
import { requireSupabase } from "@/lib/supabase";
import { fail } from "./_shared";

export type ComplianceGrain = "DAY" | "WEEK" | "MONTH";

export interface ComplianceRow {
  periodStart: string; businessUnitId: string | null; place: string;
  due: number; onTime: number; late: number; missed: number; notYet: number; breaches: number;
  /** Null when nothing had fallen due: no percentage, not 0 %. */
  compliancePercent: number | null;
}

export async function fetchHaccpCompliance(orgId: string, from: string, to: string, grain: ComplianceGrain): Promise<ComplianceRow[]> {
  const { data, error } = await requireSupabase().rpc("haccp_compliance", { p_org: orgId, p_from: from, p_to: to, p_grain: grain });
  if (error) fail("fetchHaccpCompliance", error);
  return ((data ?? []) as any[]).map((r) => ({
    periodStart: r.period_start, businessUnitId: r.business_unit_id ?? null, place: r.place,
    due: r.due, onTime: r.on_time, late: r.late, missed: r.missed, notYet: r.not_yet, breaches: r.breaches,
    compliancePercent: r.compliance_percent === null ? null : Number(r.compliance_percent),
  }));
}
