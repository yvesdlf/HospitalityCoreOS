// Reporting-tool keys (INS-009, 0291). The secret comes back from
// create_bi_key once and is never readable again; only its last four
// characters are kept for recognising it.
import { requireSupabase } from "@/lib/supabase";

export type BiDataset = "SALES" | "COST_OF_GOODS";

export interface BiKey {
  id: string; name: string; hint: string; datasets: BiDataset[];
  expiresOn: string | null; createdByEmail: string | null; createdAt: string;
  lastUsedAt: string | null; revokedAt: string | null; revokedByEmail: string | null; revokedReason: string | null;
}

export interface BiCall {
  id: number; keyId: string | null; dataset: string | null; fromDate: string | null; toDate: string | null;
  rowCount: number | null; truncated: boolean; refused: string | null; calledAt: string;
}

const env = (import.meta.env ?? {}) as Record<string, string | undefined>;
/** The address a reporting tool is pointed at; the dataset is added to the end. */
export const biFeedBase = `${(env.VITE_SUPABASE_URL ?? "").replace(/\/$/, "")}/functions/v1/bi-feed`;

export async function fetchBiKeys(): Promise<BiKey[]> {
  const { data, error } = await requireSupabase().from("bi_keys")
    .select("id, name, key_hint, datasets, expires_on, created_by_email, created_at, last_used_at, revoked_at, revoked_by_email, revoked_reason")
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((r: any) => ({
    id: r.id, name: r.name, hint: r.key_hint, datasets: r.datasets, expiresOn: r.expires_on,
    createdByEmail: r.created_by_email, createdAt: r.created_at, lastUsedAt: r.last_used_at,
    revokedAt: r.revoked_at, revokedByEmail: r.revoked_by_email, revokedReason: r.revoked_reason,
  }));
}

export async function fetchBiCalls(limit = 30): Promise<BiCall[]> {
  const { data, error } = await requireSupabase().from("bi_calls")
    .select("id, key_id, dataset, from_date, to_date, row_count, truncated, refused, called_at")
    .order("called_at", { ascending: false }).limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r: any) => ({
    id: r.id, keyId: r.key_id, dataset: r.dataset, fromDate: r.from_date, toDate: r.to_date,
    rowCount: r.row_count, truncated: r.truncated, refused: r.refused, calledAt: r.called_at,
  }));
}

export async function createBiKey(orgId: string, name: string, datasets: BiDataset[], expiresOn: string | null): Promise<string> {
  const { data, error } = await requireSupabase().rpc("create_bi_key", { p_org: orgId, p_name: name, p_datasets: datasets, p_expires_on: expiresOn });
  if (error) throw new Error(error.message);
  return data as string;
}

export async function revokeBiKey(id: string, reason: string): Promise<void> {
  const { error } = await requireSupabase().rpc("revoke_bi_key", { p_key: id, p_reason: reason });
  if (error) throw new Error(error.message);
}
