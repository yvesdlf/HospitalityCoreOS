// INS-007: thresholds on the day's figures that raise an alert (0245).
import { requireSupabase } from "@/lib/supabase";
import { fail } from "./_shared";

export type AlertMetric = "NET_SALES" | "COVERS" | "LABOUR_PERCENT" | "FOOD_COST_PERCENT" | "WASTE_COST" | "GROSS_PROFIT_PERCENT";
export const ALERT_METRICS: Record<AlertMetric, string> = {
  NET_SALES: "Net sales", COVERS: "Covers", LABOUR_PERCENT: "Labour % of sales",
  FOOD_COST_PERCENT: "Food cost % of sales", WASTE_COST: "Waste", GROSS_PROFIT_PERCENT: "Gross profit %",
};

export interface MetricAlertRule {
  id: string; businessUnitId: string | null; metric: AlertMetric; comparator: "ABOVE" | "BELOW";
  threshold: string; enabled: boolean; createdBy: string; createdByEmail: string;
  lastRaised: { onDate: string; value: string } | null;
}

export async function fetchMetricAlertRules(): Promise<MetricAlertRule[]> {
  const db = requireSupabase();
  const [{ data, error }, { data: ev, error: evError }] = await Promise.all([
    db.from("metric_alert_rules").select("*").order("created_at"),
    db.from("metric_alert_events").select("rule_id, on_date, value").order("on_date", { ascending: false }).limit(500),
  ]);
  if (error) fail("fetchMetricAlertRules", error);
  if (evError) fail("fetchMetricAlertRules/events", evError);
  const last = new Map<string, { onDate: string; value: string }>();
  for (const e of (ev ?? []) as any[]) if (!last.has(e.rule_id)) last.set(e.rule_id, { onDate: e.on_date, value: String(e.value) });
  return ((data ?? []) as any[]).map((r) => ({
    id: r.id, businessUnitId: r.business_unit_id ?? null, metric: r.metric, comparator: r.comparator,
    threshold: String(r.threshold), enabled: r.enabled, createdBy: r.created_by, createdByEmail: r.created_by_email,
    lastRaised: last.get(r.id) ?? null,
  }));
}

export async function addMetricAlertRule(orgId: string, r: { businessUnitId: string | null; metric: AlertMetric; comparator: "ABOVE" | "BELOW"; threshold: string }): Promise<void> {
  const { error } = await requireSupabase().from("metric_alert_rules").insert({
    org_id: orgId, business_unit_id: r.businessUnitId, metric: r.metric, comparator: r.comparator, threshold: r.threshold,
  });
  if (error) fail("addMetricAlertRule", error);
}

export async function setMetricAlertEnabled(id: string, enabled: boolean): Promise<void> {
  const { error } = await requireSupabase().from("metric_alert_rules").update({ enabled }).eq("id", id);
  if (error) fail("setMetricAlertEnabled", error);
}

export async function deleteMetricAlertRule(id: string): Promise<void> {
  const { error } = await requireSupabase().from("metric_alert_rules").delete().eq("id", id);
  if (error) fail("deleteMetricAlertRule", error);
}
