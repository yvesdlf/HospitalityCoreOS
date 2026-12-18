// LOG-008: the log's calendar, search and same-weekday figures (0247).
import { requireSupabase } from "@/lib/supabase";
import { fail } from "./_shared";

export interface LogHistoryRow {
  onDate: string; logId: string; status: "DRAFT" | "SUBMITTED";
  /** Null: unknown. Net sales is also null for a reader without Revenue. */
  covers: string | null; netSales: string | null;
  weather: string | null; noteCount: number;
}

export async function fetchLogHistory(orgId: string, from: string, to: string): Promise<LogHistoryRow[]> {
  const { data, error } = await requireSupabase().rpc("daily_log_history", { p_org: orgId, p_from: from, p_to: to });
  if (error) fail("fetchLogHistory", error);
  return ((data ?? []) as any[]).map((r) => ({
    onDate: r.on_date, logId: r.log_id, status: r.status,
    covers: r.covers === null ? null : String(r.covers), netSales: r.net_sales === null ? null : String(r.net_sales),
    weather: r.weather ?? null, noteCount: r.note_count ?? 0,
  }));
}

export interface LogSearchHit { onDate: string; logId: string; foundIn: "Summary" | "Note" | "Addendum"; excerpt: string }

export async function searchLogs(orgId: string, q: string): Promise<LogSearchHit[]> {
  const { data, error } = await requireSupabase().rpc("daily_log_search", { p_org: orgId, p_q: q });
  if (error) fail("searchLogs", error);
  return ((data ?? []) as any[]).map((r) => ({ onDate: r.on_date, logId: r.log_id, foundIn: r.found_in, excerpt: r.excerpt ?? "" }));
}
