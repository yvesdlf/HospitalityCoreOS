// ---------------------------------------------------------------------------
// The daily log (0199, LOG-003)
// ---------------------------------------------------------------------------
// Every rule that matters (the lock on submit, who signed a note, the venue
// an entry belongs to) is a trigger. This file only reads and writes rows,
// and what the database refuses comes back as the error it raised.
// ---------------------------------------------------------------------------

import { requireSupabase } from "@/lib/supabase";
import { fail } from "./_shared";
import type { Pull } from "@/engine/daily-log";

export type DailyLogStatus = "DRAFT" | "SUBMITTED";

export interface DailyLog {
  id: string;
  onDate: string;
  status: DailyLogStatus;
  summary: string | null;
  startedByEmail: string | null;
  submittedByEmail: string | null;
  submittedAt: string | null;
  version: number;
  updatedAt: string;
}

export interface DailyLogPeriod {
  id: string;
  service: string;
  personInChargeEmployeeId: string | null;
  personInChargeName: string | null;
  sortOrder: number;
}

export interface DailyLogNote {
  id: string;
  businessUnitId: string | null;
  body: string;
  writtenByEmail: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DailyLogDay {
  log: DailyLog;
  periods: DailyLogPeriod[];
  notes: DailyLogNote[];
}

function toLog(r: any): DailyLog {
  return {
    id: r.id, onDate: r.on_date, status: r.status, summary: r.summary ?? null,
    startedByEmail: r.started_by_email ?? null, submittedByEmail: r.submitted_by_email ?? null,
    submittedAt: r.submitted_at ?? null, version: r.version, updatedAt: r.updated_at,
  };
}

/** The venue's log for a day, or null when nobody has started it. */
export async function fetchDailyLog(onDate: string): Promise<DailyLogDay | null> {
  const db = requireSupabase();
  const { data, error } = await db.from("daily_logs").select("*").eq("on_date", onDate).maybeSingle();
  if (error) fail("fetchDailyLog", error);
  if (!data) return null;
  const [periods, notes] = await Promise.all([
    db.from("daily_log_periods").select("*").eq("log_id", data.id).order("sort_order").order("created_at"),
    db.from("daily_log_notes").select("*").eq("log_id", data.id).order("created_at"),
  ]);
  if (periods.error) fail("fetchDailyLog(periods)", periods.error);
  if (notes.error) fail("fetchDailyLog(notes)", notes.error);
  return {
    log: toLog(data),
    periods: (periods.data ?? []).map((p: any) => ({
      id: p.id, service: p.service, personInChargeEmployeeId: p.person_in_charge_employee_id ?? null,
      personInChargeName: p.person_in_charge_name ?? null, sortOrder: p.sort_order,
    })),
    notes: (notes.data ?? []).map((n: any) => ({
      id: n.id, businessUnitId: n.business_unit_id ?? null, body: n.body,
      writtenByEmail: n.written_by_email ?? null, createdAt: n.created_at, updatedAt: n.updated_at,
    })),
  };
}

/**
 * Start the day's log. Two managers pressing Start at once both end up on
 * the one log: the second insert meets the one-a-day key and reads the first.
 */
export async function startDailyLog(orgId: string, onDate: string): Promise<void> {
  const { error } = await requireSupabase().from("daily_logs").insert({ org_id: orgId, on_date: onDate });
  if (error && (error as { code?: string }).code !== "23505") fail("startDailyLog", error);
}

export async function saveDailyLogSummary(id: string, summary: string): Promise<string> {
  const { data, error } = await requireSupabase().from("daily_logs")
    .update({ summary: summary.trim() === "" ? null : summary }).eq("id", id).select("updated_at").single();
  if (error) fail("saveDailyLogSummary", error);
  return data.updated_at as string;
}

export async function addDailyLogPeriod(logId: string, p: {
  service: string; personInChargeEmployeeId?: string | null; personInChargeName?: string | null; sortOrder: number;
}): Promise<void> {
  const { error } = await requireSupabase().from("daily_log_periods").insert({
    log_id: logId, service: p.service.trim(),
    person_in_charge_employee_id: p.personInChargeEmployeeId ?? null,
    person_in_charge_name: p.personInChargeName?.trim() || null, sort_order: p.sortOrder,
  });
  if (error) fail("addDailyLogPeriod", error);
}

export async function removeDailyLogPeriod(id: string): Promise<void> {
  const { error } = await requireSupabase().from("daily_log_periods").delete().eq("id", id);
  if (error) fail("removeDailyLogPeriod", error);
}

export async function addDailyLogNote(logId: string, businessUnitId: string | null, body: string): Promise<void> {
  const { error } = await requireSupabase().from("daily_log_notes")
    .insert({ log_id: logId, business_unit_id: businessUnitId, body: body.trim() });
  if (error) fail("addDailyLogNote", error);
}

export async function updateDailyLogNote(id: string, body: string): Promise<void> {
  const { error } = await requireSupabase().from("daily_log_notes").update({ body: body.trim() }).eq("id", id);
  if (error) fail("updateDailyLogNote", error);
}

export async function deleteDailyLogNote(id: string): Promise<void> {
  const { error } = await requireSupabase().from("daily_log_notes").delete().eq("id", id);
  if (error) fail("deleteDailyLogNote", error);
}

// ── The day's figures (0200, LOG-004) ───────────────────────────────────────


export async function fetchDailyLogPulls(logId: string): Promise<Pull[]> {
  // Sales rows a reader may not see are not sent (0199's policy), so nothing here filters.
  const { data, error } = await requireSupabase().from("daily_log_data_pulls").select("*")
    .eq("log_id", logId).order("taken_at", { ascending: false });
  if (error) fail("fetchDailyLogPulls", error);
  return (data ?? []).map((r: any) => ({
    id: r.id, kind: r.kind, source: r.source, takenAt: r.taken_at, takenByEmail: r.taken_by_email ?? null,
    payload: r.payload ?? {}, overrideValue: r.override_value === null ? null : Number(r.override_value),
    overrideReason: r.override_reason ?? null,
  }));
}

/** Covers, and sales where the caller may see them. Returns which kinds were pulled. */
export async function pullDailyLogFigures(logId: string): Promise<string[]> {
  const { data, error } = await requireSupabase().rpc("pull_daily_log_figures", { p_log: logId });
  if (error) fail("pullDailyLogFigures", error);
  return (data ?? []) as string[];
}

/** A correction is a new pull carrying the takings' figures and the manager's, never an edit. */
export async function correctDailyLogCovers(logId: string, from: Pull | undefined, value: number, reason: string): Promise<void> {
  const { error } = await requireSupabase().from("daily_log_data_pulls").insert({
    log_id: logId, kind: "COVERS", source: from?.source ?? "manual", payload: from?.payload ?? { covers: null },
    override_value: value, override_reason: reason.trim(),
  });
  if (error) fail("correctDailyLogCovers", error);
}

/**
 * The day's forecast from a weather feed (0272), credited to its source.
 * False when no feed has a forecast for the day; refused where a person
 * already typed the weather.
 */
export async function pullDailyLogWeather(logId: string): Promise<boolean> {
  const { data, error } = await requireSupabase().rpc("pull_daily_log_weather", { p_log: logId });
  if (error) fail("pullDailyLogWeather", error);
  return data === true;
}

export async function recordDailyLogWeather(logId: string, w: { conditions: string; highC: number | null; lowC: number | null }): Promise<void> {
  const { error } = await requireSupabase().from("daily_log_data_pulls").insert({
    log_id: logId, kind: "WEATHER", source: "manual",
    payload: { conditions: w.conditions.trim(), high_c: w.highC, low_c: w.lowC },
  });
  if (error) fail("recordDailyLogWeather", error);
}

// ── Submit and addenda (0199, LOG-006) ──────────────────────────────────────

/** Who submitted it and when are the database's (0199); the client sends only the status. */
export async function submitDailyLog(id: string): Promise<void> {
  const { error } = await requireSupabase().from("daily_logs").update({ status: "SUBMITTED" }).eq("id", id);
  if (error) fail("submitDailyLog", error);
}

/** Reopen a submitted log (0258). The database decides who may: the executive chef or deputy. */
export async function reopenDailyLog(id: string, reason: string): Promise<void> {
  const { error } = await requireSupabase().rpc("reopen_daily_log", { p_log: id, p_reason: reason });
  if (error) fail("reopenDailyLog", error);
}

export interface DailyLogAddendum {
  id: string;
  body: string;
  writtenByEmail: string;
  createdAt: string;
}

export async function fetchDailyLogAddenda(logId: string): Promise<DailyLogAddendum[]> {
  const { data, error } = await requireSupabase().from("daily_log_addenda").select("*")
    .eq("log_id", logId).order("created_at");
  if (error) fail("fetchDailyLogAddenda", error);
  return (data ?? []).map((r: any) => ({ id: r.id, body: r.body, writtenByEmail: r.written_by_email, createdAt: r.created_at }));
}

export async function addDailyLogAddendum(logId: string, body: string): Promise<void> {
  const { error } = await requireSupabase().from("daily_log_addenda").insert({ log_id: logId, body: body.trim() });
  if (error) fail("addDailyLogAddendum", error);
}

// ── Sharing (0202, LOG-007) ─────────────────────────────────────────────────

/** A notice to the log's readers, sent on by email where the venue has it switched on. */
export async function shareDailyLog(id: string, note: string): Promise<void> {
  const { error } = await requireSupabase().rpc("share_daily_log", { p_log: id, p_note: note.trim() || null });
  if (error) fail("shareDailyLog", error);
}
