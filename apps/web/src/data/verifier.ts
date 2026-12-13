// ---------------------------------------------------------------------------
// The verifier's flags and settings (0203, VER-002 and VER-003)
// ---------------------------------------------------------------------------
// The checks run here, in the browser, over records the signed-in supervisor
// can already read, with no model and nothing sent anywhere else. The
// database decides the rest: which venue a flag belongs to, whether its
// check is switched on, whether the same finding was already flagged, and
// whether the person deciding did the work.
// ---------------------------------------------------------------------------

import { requireSupabase } from "@/lib/supabase";
import { fail } from "./_shared";
import {
  CHECK_KEYS, RULES_VERSION, runChecks, type CheckKey, type CoolingCurve, type CountEntry, type Flag,
  type HaccpReading, type VerifierSettings,
} from "@/engine/verifier";

export interface StoredSetting { id: string; checkKey: CheckKey; enabled: boolean; threshold: number; updatedByEmail: string | null; updatedAt: string }

export async function fetchVerifierSettings(): Promise<StoredSetting[]> {
  const { data, error } = await requireSupabase().from("verifier_settings").select("*").order("check_key");
  if (error) fail("fetchVerifierSettings", error);
  return (data ?? []).map((r: any) => ({
    id: r.id, checkKey: r.check_key, enabled: r.enabled, threshold: Number(r.threshold),
    updatedByEmail: r.updated_by_email, updatedAt: r.updated_at,
  }));
}

/** Owner only (0203). For anybody else row security hides the row, so zero rows means refused. */
export async function saveVerifierSetting(id: string, enabled: boolean, threshold: number): Promise<void> {
  const { data, error } = await requireSupabase().from("verifier_settings")
    .update({ enabled, threshold }).eq("id", id).select("id");
  if (error) fail("saveVerifierSetting", error);
  if (!data || data.length === 0) throw new Error("Only an owner of this venue changes the verifier's checks.");
}

export function settingsFrom(stored: StoredSetting[]): VerifierSettings {
  const out = {} as VerifierSettings;
  for (const k of CHECK_KEYS) {
    const s = stored.find((x) => x.checkKey === k);
    // A check missing from the venue's rows is off: silence is never "on".
    out[k] = { enabled: s?.enabled ?? false, threshold: s?.threshold ?? 0 };
  }
  return out;
}

export type FlagOutcome = "ACCEPTED" | "DISMISSED";

export interface StoredFlag {
  id: string;
  checkKey: CheckKey;
  rulesVersion: string;
  recordTable: Flag["recordTable"];
  recordId: string;
  detail: string;
  raisedAt: string;
  raisedByEmail: string | null;
  outcome: { outcome: FlagOutcome; reason: string | null; decidedByEmail: string; decidedAt: string } | null;
}

export async function fetchVerifierFlags(): Promise<StoredFlag[]> {
  const { data, error } = await requireSupabase().from("verifier_flags")
    .select("*, verifier_flag_outcomes(outcome, reason, decided_by_email, decided_at)")
    .order("raised_at", { ascending: false }).limit(500);
  if (error) fail("fetchVerifierFlags", error);
  return (data ?? []).map((r: any) => {
    const o = Array.isArray(r.verifier_flag_outcomes) ? r.verifier_flag_outcomes[0] : r.verifier_flag_outcomes;
    return {
      id: r.id, checkKey: r.check_key, rulesVersion: r.rules_version, recordTable: r.record_table,
      recordId: r.record_id, detail: r.detail, raisedAt: r.raised_at, raisedByEmail: r.raised_by_email,
      outcome: o ? { outcome: o.outcome, reason: o.reason, decidedByEmail: o.decided_by_email, decidedAt: o.decided_at } : null,
    };
  });
}

export async function decideVerifierFlag(flagId: string, outcome: FlagOutcome, reason: string): Promise<void> {
  const { error } = await requireSupabase().from("verifier_flag_outcomes")
    .insert({ flag_id: flagId, outcome, reason: reason.trim() || null });
  if (error) fail("decideVerifierFlag", error);
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/** The records of the last `days` days, shaped for the checks. */
async function recentRecords(days: number): Promise<{ readings: HaccpReading[]; curves: CoolingCurve[]; counts: CountEntry[] }> {
  const db = requireSupabase();
  const since = new Date(Date.now() - days * 86_400_000);
  const [recs, tasks, logs, counts] = await Promise.all([
    db.from("haccp_records").select("id, form_id, covers_date, shift, values, completed_at, haccp_forms(fields)")
      .gte("covers_date", isoDay(since)).limit(5000),
    db.from("haccp_tasks").select("record_id, due_at").not("record_id", "is", null).gte("covers_date", isoDay(since)).limit(5000),
    // Readings in the order they were entered, said explicitly: an embedded list has no order of its own,
    // and "times run backwards" must mean the record's times, not the order rows came back in.
    db.from("cooling_logs").select("id, started_at, start_temperature_c, cooling_readings(read_at, temperature_c, created_at)")
      .gte("started_at", since.toISOString()).order("created_at", { referencedTable: "cooling_readings" }).limit(2000),
    // Stocktake lines, not COUNT movements: those hold the correction, not what was counted.
    db.from("stocktake_lines").select("id, product_id, counted_qty, expected_qty, counted_at, stocktakes(location_id)")
      .not("counted_qty", "is", null).gte("counted_at", since.toISOString()).limit(5000),
  ]);
  // A section the supervisor may not read comes back as an error: its checks simply have nothing to look at.
  const due = new Map((tasks.data ?? []).map((t: any) => [t.record_id as string, t.due_at as string]));
  const readings: HaccpReading[] = (recs.data ?? []).map((r: any) => ({
    recordId: r.id, formId: r.form_id, coversDate: r.covers_date, shift: r.shift ?? null,
    completedAt: r.completed_at, dueAt: due.get(r.id) ?? null, values: r.values ?? {},
    temperatureFields: ((r.haccp_forms?.fields ?? []) as any[])
      .filter((f) => f.type === "number" && f.unit === "°C").map((f) => f.label as string),
  }));
  const curves: CoolingCurve[] = (logs.data ?? []).map((l: any) => ({
    recordId: l.id,
    readings: [
      ...(l.start_temperature_c == null ? [] : [{ at: l.started_at, c: Number(l.start_temperature_c) }]),
      // Entered order is the record's order; sorting by time would hide a reading timed before the one before it.
      ...((l.cooling_readings ?? []) as any[]).map((c) => ({ at: c.read_at, c: Number(c.temperature_c) })),
    ],
  }));
  const countEntries: CountEntry[] = (counts.data ?? []).map((l: any) => ({
    lineId: l.id, productId: l.product_id, locationId: l.stocktakes?.location_id ?? null,
    counted: Number(l.counted_qty), expected: l.expected_qty == null ? null : Number(l.expected_qty), countedAt: l.counted_at,
  }));
  return { readings, curves, counts: countEntries };
}

/** Runs the switched-on checks over the last week. Returns how many flags were new. */
export async function runVerifier(stored: StoredSetting[], days = 7): Promise<{ found: number; added: number }> {
  const flags = runChecks(await recentRecords(days), settingsFrom(stored));
  if (flags.length === 0) return { found: 0, added: 0 };
  const { data, error } = await requireSupabase().from("verifier_flags").upsert(
    flags.map((f) => ({
      // The database sets the venue and the hash from the record and the inputs.
      org_id: "00000000-0000-0000-0000-000000000000", inputs_hash: "-",
      check_key: f.check, rules_version: RULES_VERSION, record_table: f.recordTable, record_id: f.recordId,
      detail: f.detail, inputs: f.inputs,
    })),
    { onConflict: "org_id,check_key,record_table,record_id,inputs_hash", ignoreDuplicates: true },
  ).select("id");
  if (error) fail("runVerifier", error);
  return { found: flags.length, added: data?.length ?? 0 };
}
