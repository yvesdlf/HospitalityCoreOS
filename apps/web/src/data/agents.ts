// AI agents over MCP (INT-009, 0297). A key acts as the person who made it;
// the secret comes back from create_agent_key once and is never readable
// again. Proposals are settled here, in the person's own session, which the
// database requires.
import { requireSupabase } from "@/lib/supabase";

export interface AgentKey {
  id: string; userId: string; userEmail: string | null; name: string; hint: string; expiresOn: string;
  createdAt: string; lastUsedAt: string | null; revokedAt: string | null; revokedByEmail: string | null; revokedReason: string | null;
}
export interface AgentCall {
  id: number; keyId: string | null; userEmail: string | null; tool: string | null;
  outcome: "OK" | "REFUSED" | "ERROR"; detail: string | null; rowCount: number | null; calledAt: string;
}
export interface ProposalLine { product_id: string; quantity: number; unit: string; reason?: string }
export interface AgentProposal {
  id: string; kind: "WASTE" | "REQUISITION"; summary: string;
  payload: { lines?: ProposalLine[]; note?: string; needed_by?: string | null; justification?: string };
  status: "PENDING" | "DONE" | "DECLINED"; proposedAt: string; settledAt: string | null; settledNote: string | null;
}

const env = (import.meta.env ?? {}) as Record<string, string | undefined>;
/** The address an agent is pointed at. */
export const mcpEndpoint = `${(env.VITE_SUPABASE_URL ?? "").replace(/\/$/, "")}/functions/v1/mcp`;

const fail = (e: { message: string } | null) => { if (e) throw new Error(e.message); };

export async function fetchAgentAccess(orgId: string): Promise<{ enabled: boolean; changedByEmail: string | null; changedAt: string | null }> {
  const { data, error } = await requireSupabase().from("agent_access").select("enabled, changed_by_email, changed_at")
    .eq("org_id", orgId).maybeSingle();
  fail(error);
  return { enabled: data?.enabled ?? false, changedByEmail: data?.changed_by_email ?? null, changedAt: data?.changed_at ?? null };
}

export async function setAgentAccess(orgId: string, enabled: boolean): Promise<void> {
  const { error } = await requireSupabase().rpc("set_agent_access", { p_org: orgId, p_enabled: enabled });
  fail(error);
}

export async function fetchAgentKeys(orgId: string): Promise<AgentKey[]> {
  const { data, error } = await requireSupabase().from("agent_keys")
    .select("id, user_id, user_email, name, key_hint, expires_on, created_at, last_used_at, revoked_at, revoked_by_email, revoked_reason")
    .eq("org_id", orgId).order("created_at", { ascending: false });
  fail(error);
  return (data ?? []).map((r: any) => ({
    id: r.id, userId: r.user_id, userEmail: r.user_email, name: r.name, hint: r.key_hint, expiresOn: r.expires_on,
    createdAt: r.created_at, lastUsedAt: r.last_used_at, revokedAt: r.revoked_at, revokedByEmail: r.revoked_by_email,
    revokedReason: r.revoked_reason,
  }));
}

export async function createAgentKey(orgId: string, name: string, expiresOn: string): Promise<string> {
  const { data, error } = await requireSupabase().rpc("create_agent_key", { p_org: orgId, p_name: name, p_expires_on: expiresOn });
  fail(error);
  return data as string;
}

export async function revokeAgentKey(id: string, reason: string): Promise<void> {
  const { error } = await requireSupabase().rpc("revoke_agent_key", { p_key: id, p_reason: reason });
  fail(error);
}

export async function fetchAgentCalls(orgId: string, limit = 50): Promise<AgentCall[]> {
  const { data, error } = await requireSupabase().from("agent_calls")
    .select("id, key_id, user_email, tool, outcome, detail, row_count, called_at")
    .eq("org_id", orgId).order("called_at", { ascending: false }).limit(limit);
  fail(error);
  return (data ?? []).map((r: any) => ({
    id: r.id, keyId: r.key_id, userEmail: r.user_email, tool: r.tool, outcome: r.outcome, detail: r.detail,
    rowCount: r.row_count, calledAt: r.called_at,
  }));
}

export async function fetchProposals(orgId: string): Promise<AgentProposal[]> {
  const { data, error } = await requireSupabase().from("agent_proposals")
    .select("id, kind, summary, payload, status, proposed_at, settled_at, settled_note")
    .eq("org_id", orgId).order("proposed_at", { ascending: false }).limit(100);
  fail(error);
  return (data ?? []).map((r: any) => ({
    id: r.id, kind: r.kind, summary: r.summary, payload: r.payload ?? {}, status: r.status,
    proposedAt: r.proposed_at, settledAt: r.settled_at, settledNote: r.settled_note,
  }));
}

export async function settleProposal(id: string, status: "DONE" | "DECLINED", note: string | null): Promise<void> {
  const { error } = await requireSupabase().rpc("settle_agent_proposal", { p_id: id, p_status: status, p_note: note });
  fail(error);
}

/** Names for the products a proposal mentions, read as the person. */
export async function productNames(ids: string[]): Promise<Record<string, string>> {
  if (ids.length === 0) return {};
  const { data, error } = await requireSupabase().from("products").select("id, name").in("id", ids);
  fail(error);
  return Object.fromEntries((data ?? []).map((r: any) => [r.id, r.name]));
}
