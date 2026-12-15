// NOT-004: the signed-in person's day (0248).
import { requireSupabase } from "@/lib/supabase";
import type { MyDayItem } from "@/engine/my-day";
import { fail } from "./_shared";

export async function fetchMyDay(orgId: string, onDate: string): Promise<MyDayItem[]> {
  const { data, error } = await requireSupabase().rpc("my_day", { p_org: orgId, p_on: onDate });
  if (error) fail("fetchMyDay", error);
  return ((data ?? []) as any[]).map((r) => ({
    kind: r.kind, ref: r.ref, title: r.title, detail: r.detail ?? null, dueAt: r.due_at ?? null, state: r.state,
  }));
}
