// ---------------------------------------------------------------------------
// Prep ticks at the station (PRO-002, 0229)
// ---------------------------------------------------------------------------

import { requireSupabase } from "@/lib/supabase";
import { Refused, type PendingCount, type SendAnswer } from "@/engine/offline-sync";
import { fail } from "./_shared";

export interface PrepTick {
  planId: string;
  subRecipeId: string;
  done: boolean;
  version: number;
  tickedBy: string | null;
  tickedAt: string;
}

export const tickLineId = (planId: string, subRecipeId: string) => `${planId}|${subRecipeId}`;

export async function fetchPrepTicks(planId: string): Promise<PrepTick[]> {
  const { data, error } = await requireSupabase()
    .from("prep_ticks").select("*").eq("plan_id", planId);
  if (error) fail("fetchPrepTicks", error);
  return (data ?? []).map((r: any) => ({
    planId: r.plan_id, subRecipeId: r.sub_recipe_id, done: Boolean(r.done),
    version: Number(r.version), tickedBy: r.ticked_by_email ?? null, tickedAt: r.ticked_at,
  }));
}

// As for counts: only the function's own answers drop a queued tick.
const ANSWERS_ABOUT_THE_TICK = new Set(["P0002", "22023", "42501"]);

export async function sendPrepTick(p: PendingCount): Promise<SendAnswer> {
  const [planId, subRecipeId] = p.lineId.split("|");
  const { data, error } = await requireSupabase().rpc("record_prep_tick", {
    p_plan: planId, p_sub_recipe: subRecipeId, p_done: p.qty === 1, p_base_version: p.baseVersion,
  });
  if (error) {
    const ours = ANSWERS_ABOUT_THE_TICK.has(error.code ?? "")
      && !/permission denied for (function|table|schema|view)/i.test(error.message ?? "");
    if (ours) throw new Refused(error.message);
    throw new Error(error.message || "no answer from the server");
  }
  return data as SendAnswer;
}
