// Crash reports kept in the venue's own database (PLT-009, 0212). Read by
// administrators only; RLS returns nothing to anybody else.
import { requireSupabase } from "@/lib/supabase";
import { fail } from "./_shared";

export interface ClientError {
  id: string;
  occurredAt: string;
  message: string;
  whereSeen: string;
  correlationId: string | null;
  path: string | null;
  userId: string;
}

export async function fetchClientErrors(limit = 100): Promise<ClientError[]> {
  const { data, error } = await requireSupabase()
    .from("client_errors")
    .select("id, occurred_at, message, where_seen, correlation_id, path, user_id")
    .order("occurred_at", { ascending: false })
    .limit(limit);
  if (error) fail("fetchClientErrors", error);
  return (data ?? []).map((r: any) => ({
    id: r.id, occurredAt: r.occurred_at, message: r.message, whereSeen: r.where_seen,
    correlationId: r.correlation_id ?? null, path: r.path ?? null, userId: r.user_id,
  }));
}
