// ---------------------------------------------------------------------------
// Checklists (NOT-005): forms, runs and answers (0102, 0207, 0223)
// ---------------------------------------------------------------------------
import { requireSupabase } from "@/lib/supabase";
import { fail } from "./_shared";
import type { ChecklistItem } from "@/engine/checklist-items";

export interface ChecklistForm {
  id: string; title: string; category: string | null; items: ChecklistItem[];
  version: number; active: boolean;
}

export async function fetchChecklistForms(): Promise<ChecklistForm[]> {
  const { data, error } = await requireSupabase().from("checklist_forms")
    .select("id, title, category, items, version, active").order("title");
  if (error) fail("fetchChecklistForms", error);
  return (data ?? []).map((r: any) => ({
    id: r.id, title: r.title, category: r.category, items: r.items ?? [], version: r.version, active: r.active,
  }));
}

/** New when id is null. An edit bumps the version in the database (0102); past runs keep theirs. */
export async function saveChecklistForm(id: string | null, form: { title: string; category: string | null; items: ChecklistItem[] }): Promise<void> {
  const row = { title: form.title.trim(), category: form.category, items: form.items };
  const db = requireSupabase();
  const { error } = id
    ? await db.from("checklist_forms").update(row).eq("id", id)
    : await db.from("checklist_forms").insert(row);
  if (error) fail("saveChecklistForm", error);
}

export async function startChecklistRun(formId: string): Promise<string> {
  const { data, error } = await requireSupabase().from("checklist_runs")
    .insert({ form_id: formId }).select("id").single();
  if (error) fail("startChecklistRun", error);
  return (data as any).id;
}

export interface ChecklistRun {
  id: string; formId: string; formVersion: number; status: string;
  items: ChecklistItem[];
  answers: Record<string, { value: string | null; passed: boolean | null }>;
  startedAt: string; scorePercent: number | null; passed: boolean | null;
  title: string | null;
}

function toRun(r: any): ChecklistRun {
  return {
    id: r.id, formId: r.form_id, formVersion: r.form_version, status: r.status,
    items: r.items_at_the_time ?? [],
    answers: Object.fromEntries((r.checklist_answers ?? []).map((a: any) => [a.item_key, { value: a.value, passed: a.passed }])),
    startedAt: r.started_at,
    scorePercent: r.score_percent === null || r.score_percent === undefined ? null : Number(r.score_percent),
    passed: r.passed ?? null,
    title: r.checklist_forms?.title ?? null,
  };
}

export async function fetchChecklistRun(id: string): Promise<ChecklistRun> {
  const { data, error } = await requireSupabase().from("checklist_runs")
    .select("*, checklist_answers(item_key, value, passed), checklist_forms(title)").eq("id", id).single();
  if (error) fail("fetchChecklistRun", error);
  return toRun(data);
}

export async function fetchRecentRuns(): Promise<ChecklistRun[]> {
  const { data, error } = await requireSupabase().from("checklist_runs")
    .select("*, checklist_forms(title)").order("started_at", { ascending: false }).limit(50);
  if (error) fail("fetchRecentRuns", error);
  return (data ?? []).map(toRun);
}

/**
 * One answer per item (unique in 0102). Answers cannot be deleted, so a
 * changed answer is an update of the row, which re-runs the judging trigger.
 */
export async function answerChecklistItem(runId: string, key: string, value: string, exists: boolean): Promise<void> {
  const db = requireSupabase();
  const { error } = exists
    ? await db.from("checklist_answers").update({ value }).eq("run_id", runId).eq("item_key", key)
    : await db.from("checklist_answers").insert({ run_id: runId, item_key: key, value });
  if (error) fail("answerChecklistItem", error);
}

export async function completeChecklistRun(runId: string): Promise<boolean> {
  const { data, error } = await requireSupabase().rpc("complete_checklist_run", { p_run: runId });
  if (error) fail("completeChecklistRun", error);
  return Boolean(data);
}
