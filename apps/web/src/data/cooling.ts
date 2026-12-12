// ---------------------------------------------------------------------------
// Cooling logs (HAC-005; 0100, 0185)
// ---------------------------------------------------------------------------
// What is due and whether it is overdue comes from cooling_status, which the
// database computes from the venue's own limits. Who started a batch and who
// read it are stamped there too; the client sends only the readings.
// ---------------------------------------------------------------------------

import { requireSupabase } from "@/lib/supabase";
import { fail } from "./_shared";

export type CoolingStage = "TWO_HOUR" | "SIX_HOUR";

export interface CoolingBatch {
  id: string;
  product: string;
  startTemperature: number;
  startedAt: string;
  startedBy: string | null;
  finishedAt: string | null;
  nextStage: CoolingStage | null;
  nextDueAt: string | null;
  overdue: boolean;
  lastTemperature: number | null;
  breach: boolean;
  breachDetail: string | null;
  correctiveAction: string | null;
}

export async function fetchCooling(): Promise<CoolingBatch[]> {
  const { data, error } = await requireSupabase().from("cooling_status")
    .select("*").order("started_at", { ascending: false }).limit(50);
  if (error) fail("fetchCooling", error);
  return (data ?? []).map((r: any) => ({
    id: r.cooling_log_id, product: r.product_description,
    startTemperature: Number(r.start_temperature_c), startedAt: r.started_at,
    startedBy: r.started_by_email ?? null, finishedAt: r.finished_at ?? null,
    nextStage: r.next_stage ?? null, nextDueAt: r.next_due_at ?? null,
    overdue: Boolean(r.overdue),
    lastTemperature: r.last_temperature_c === null ? null : Number(r.last_temperature_c),
    breach: Boolean(r.breach), breachDetail: r.breach_detail ?? null,
    correctiveAction: r.corrective_action ?? null,
  }));
}

export async function startCooling(product: string, startTemperature: number): Promise<void> {
  const db = requireSupabase();
  const { data: org, error: orgError } = await db.rpc("auth_default_org_id");
  if (orgError) fail("startCooling/org", orgError);
  const { error } = await db.from("cooling_logs")
    .insert({ org_id: org, product_description: product, start_temperature_c: startTemperature });
  if (error) fail("startCooling", error);
}

export async function recordCoolingReading(logId: string, stage: CoolingStage, temperature: number): Promise<void> {
  const { error } = await requireSupabase().from("cooling_readings")
    .insert({ cooling_log_id: logId, stage, temperature_c: temperature });
  if (error) fail("recordCoolingReading", error);
}

export async function finishCooling(logId: string, correctiveAction: string | null): Promise<void> {
  const { data, error } = await requireSupabase().from("cooling_logs")
    .update({ finished_at: new Date().toISOString(), corrective_action: correctiveAction })
    .eq("id", logId).select("id");
  if (error) fail("finishCooling", error);
  if ((data ?? []).length === 0) throw new Error("You may not finish cooling logs here.");
}
