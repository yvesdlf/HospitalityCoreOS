// The checks that were due, from each sheet's frequency and the venue's
// shifts (HAC-002, 0191). The database generates them and decides done,
// due or missed; a missed one cannot be deleted, so this only reads.
import { requireSupabase } from "@/lib/supabase";
import { fail } from "./_shared";

export interface HaccpTask {
  id: string; formId: string; coversDate: string; periodEnd: string;
  shiftName: string | null; dueAt: string;
  status: "DONE" | "DUE" | "MISSED"; late: boolean;
  completedByEmail: string | null;
}

export async function fetchHaccpTasks(today: string, sinceDays = 7): Promise<HaccpTask[]> {
  const db = requireSupabase();
  const { data: org, error: orgErr } = await db.rpc("auth_default_org_id");
  if (orgErr) fail("fetchHaccpTasks/org", orgErr);
  // Make sure today's exist even if the hourly timer has not run since the
  // venue opened; idempotent.
  const gen = await db.rpc("generate_haccp_tasks", { p_org: org, p_day: today });
  if (gen.error) fail("fetchHaccpTasks/generate", gen.error);
  const since = new Date(Date.parse(`${today}T00:00:00Z`) - sinceDays * 86_400_000).toISOString().slice(0, 10);
  const { data, error } = await db.from("haccp_task_status").select("*")
    .gte("period_end", since).lte("covers_date", today).order("due_at");
  if (error) fail("fetchHaccpTasks", error);
  return (data ?? []).map((r: any) => ({
    id: r.id, formId: r.form_id, coversDate: r.covers_date, periodEnd: r.period_end,
    shiftName: r.shift_name ?? null, dueAt: r.due_at, status: r.status, late: Boolean(r.late),
    completedByEmail: r.completed_by_email ?? null,
  }));
}
