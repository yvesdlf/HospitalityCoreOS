// Calibration plans, the due list and recorded checks (AST-005, 0194).
// Pass or fail, the tolerance, and the incident a failure raises are the
// database's; nothing here decides them.
import { requireSupabase } from "@/lib/supabase";
import { fail } from "./_shared";

export type CalibrationMethod = "ICE_POINT" | "BOILING_POINT" | "REFERENCE_PROBE" | "EXTERNAL";
export type CalibrationStatus = "NEVER" | "FAILED" | "OVERDUE" | "DUE_SOON" | "OK";

export interface CalibrationDue {
  assetId: string; code: string; name: string;
  intervalDays: number; tolerance: number; unit: string; method: CalibrationMethod;
  lastCheckedOn: string | null; lastPassed: boolean | null; lastIncidentId: string | null;
  dueOn: string; status: CalibrationStatus;
}

export const METHOD_LABEL: Record<CalibrationMethod, string> = {
  ICE_POINT: "Ice water (0 °C)",
  BOILING_POINT: "Boiling water (100 °C)",
  REFERENCE_PROBE: "Against a reference probe",
  EXTERNAL: "External service",
};

/** The value a method reads against, where the method has one. */
export const METHOD_REFERENCE: Partial<Record<CalibrationMethod, number>> = { ICE_POINT: 0, BOILING_POINT: 100 };

export async function fetchCalibrationDue(): Promise<CalibrationDue[]> {
  const { data, error } = await requireSupabase().from("calibration_due").select("*").order("due_on");
  if (error) fail("fetchCalibrationDue", error);
  return (data ?? []).map((r: any) => ({
    assetId: r.asset_id, code: r.code, name: r.name,
    intervalDays: Number(r.interval_days), tolerance: Number(r.tolerance), unit: r.unit, method: r.method,
    lastCheckedOn: r.last_checked_on ?? null, lastPassed: r.last_passed ?? null,
    lastIncidentId: r.last_incident_id ?? null, dueOn: r.due_on, status: r.status,
  }));
}

export async function saveCalibrationPlan(input: {
  assetId: string; intervalDays: number; tolerance: number; method: CalibrationMethod;
}): Promise<void> {
  const { data, error } = await requireSupabase().from("calibration_plans").upsert({
    asset_id: input.assetId, interval_days: input.intervalDays,
    tolerance: input.tolerance, method: input.method,
  }).select("asset_id");
  if (error) fail("saveCalibrationPlan", error);
  if (!data?.length) throw new Error("The plan was not saved: you may not have edit access to maintenance.");
}

/** Returns whether it passed, as the database judged it. */
export async function recordCalibration(input: {
  assetId: string; method: CalibrationMethod; referenceValue: number; reading: number; note: string | null;
}): Promise<{ passed: boolean }> {
  const db = requireSupabase();
  const { data, error } = await db.from("calibrations").insert({
    asset_id: input.assetId, method: input.method,
    reference_value: input.referenceValue, reading: input.reading, note: input.note,
  }).select("id, passed").single();
  if (error) fail("recordCalibration", error);
  return { passed: Boolean(data?.passed) };
}
