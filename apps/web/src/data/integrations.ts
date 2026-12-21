// Connections to outside systems (INT-001, 0224). Administrators only. The
// run log is written by the database's functions, never by a table write,
// and a connection's credential can be set here but never read back.
import { requireSupabase } from "@/lib/supabase";
import type { QueuedLetter, RunLog } from "@/engine/integration-runner";
import { fail } from "./_shared";

export type Provider = "TILL_FILE" | "SIMPHONY" | "TEST" | "WEATHER_METNO" | "EVENTS_ICS"
  | "XERO" | "QUICKBOOKS" | "SAGE" | "ACCOUNTING_OTHER"
  | "LIGHTSPEED" | "SQUARE" | "TOAST" | "POS_OTHER"
  | "AI_ANTHROPIC" | "AI_OPENAI" | "AI_OLLAMA" | "AI_OTHER"
  | "LICENCE";

/** Links that hold somebody else's credentials: only an appointed administrator sees them (0282). */
export const KEYED_PROVIDERS: Provider[] = [
  "SIMPHONY", "XERO", "QUICKBOOKS", "SAGE", "ACCOUNTING_OTHER", "LIGHTSPEED", "SQUARE", "TOAST", "POS_OTHER",
  "AI_ANTHROPIC", "AI_OPENAI", "AI_OLLAMA", "AI_OTHER", "LICENCE",
];

export interface Connection {
  id: string;
  provider: Provider;
  name: string;
  settings: Record<string, string>;
  active: boolean;
  lastSuccessAt: string | null;
  lastStatus: string | null;
  openLetters: number;
  stale: boolean;
}

export interface IntegrationRun {
  id: string;
  connectionId: string;
  retryOf: string | null;
  status: "RUNNING" | "SUCCEEDED" | "PARTIAL" | "FAILED";
  startedAt: string;
  finishedAt: string | null;
  applied: number;
  duplicate: number;
  dead: number;
  error: string | null;
  startedBy: string;
}

export interface DeadLetter {
  id: string;
  connectionId: string;
  runId: string;
  key: string;
  payload: unknown;
  error: string;
  attempts: number;
  status: "OPEN" | "QUEUED" | "REPLAYED" | "DISMISSED";
  resolutionNote: string | null;
  createdAt: string;
}

export async function fetchConnections(): Promise<Connection[]> {
  const sb = requireSupabase();
  const [{ data: rows, error }, { data: fresh, error: e2 }] = await Promise.all([
    sb.from("integration_connections").select("id, provider, name, settings, active").order("created_at"),
    sb.from("integration_freshness").select("connection_id, last_success_at, last_status, open_letters, stale"),
  ]);
  if (error) fail("fetchConnections", error);
  if (e2) fail("fetchConnections", e2);
  const byId = new Map((fresh ?? []).map((f: any) => [f.connection_id, f]));
  return (rows ?? []).map((r: any) => {
    const f: any = byId.get(r.id) ?? {};
    return {
      id: r.id, provider: r.provider, name: r.name, settings: r.settings ?? {}, active: !!r.active,
      lastSuccessAt: f.last_success_at ?? null, lastStatus: f.last_status ?? null,
      openLetters: f.open_letters ?? 0, stale: !!f.stale,
    };
  });
}

export async function addConnection(input: { provider: Provider; name: string; settings: Record<string, string | number> }): Promise<string> {
  const { data, error } = await requireSupabase().from("integration_connections").insert(input).select("id").single();
  if (error) fail("addConnection", error);
  return (data as any).id;
}

export async function setConnectionActive(id: string, active: boolean): Promise<void> {
  const { error } = await requireSupabase().from("integration_connections").update({ active }).eq("id", id);
  if (error) fail("setConnectionActive", error);
}

export async function setConnectionSecret(id: string, secret: string): Promise<void> {
  const { error } = await requireSupabase().rpc("set_integration_secret", { p_connection: id, p_secret: secret });
  if (error) fail("setConnectionSecret", error);
}

export async function connectionHasSecret(id: string): Promise<boolean> {
  const { data, error } = await requireSupabase().rpc("integration_has_secret", { p_connection: id });
  if (error) fail("connectionHasSecret", error);
  return data === true;
}

export async function fetchRuns(limit = 30): Promise<IntegrationRun[]> {
  const { data, error } = await requireSupabase().from("integration_runs")
    .select("id, connection_id, retry_of, status, started_at, finished_at, items_applied, items_duplicate, items_dead, error, started_by")
    .order("started_at", { ascending: false }).limit(limit);
  if (error) fail("fetchRuns", error);
  return (data ?? []).map((r: any) => ({
    id: r.id, connectionId: r.connection_id, retryOf: r.retry_of, status: r.status,
    startedAt: r.started_at, finishedAt: r.finished_at, applied: r.items_applied,
    duplicate: r.items_duplicate, dead: r.items_dead, error: r.error, startedBy: r.started_by,
  }));
}

export async function fetchDeadLetters(): Promise<DeadLetter[]> {
  const { data, error } = await requireSupabase().from("integration_dead_letters")
    .select("id, connection_id, run_id, idempotency_key, payload, error, attempts, status, resolution_note, created_at")
    .order("created_at", { ascending: false }).limit(100);
  if (error) fail("fetchDeadLetters", error);
  return (data ?? []).map((r: any) => ({
    id: r.id, connectionId: r.connection_id, runId: r.run_id, key: r.idempotency_key, payload: r.payload,
    error: r.error, attempts: r.attempts, status: r.status, resolutionNote: r.resolution_note, createdAt: r.created_at,
  }));
}

export async function resolveDeadLetter(id: string, action: "REQUEUE" | "DISMISS", note?: string): Promise<void> {
  const { error } = await requireSupabase().rpc("resolve_integration_letter", {
    p_letter: id, p_action: action, p_note: note ?? null,
  });
  if (error) fail("resolveDeadLetter", error);
}

/** The run log the runner writes to, for one connection: 0224's functions. */
export function supabaseRunLog(connectionId: string): RunLog {
  const sb = requireSupabase();
  async function call<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    const { data, error } = await sb.rpc(fn, args);
    if (error) throw new Error(error.message);
    return data as T;
  }
  return {
    start: (retryOf) => call<string>("start_integration_run", { p_connection: connectionId, p_retry_of: retryOf ?? null }),
    alreadyApplied: (run, key) => call<boolean>("integration_item_applied", { p_run: run, p_key: key }),
    record: (run, key) => call<boolean>("record_integration_item", { p_run: run, p_key: key }),
    deadLetter: async (run, key, payload, err, attempts) => {
      await call("dead_letter_integration_item", { p_run: run, p_key: key, p_payload: payload, p_error: err, p_attempts: attempts });
    },
    finish: (run, err) => call<string>("finish_integration_run", { p_run: run, p_error: err ?? null }),
    queued: async () => (await call<any[]>("queued_integration_letters", { p_connection: connectionId }))
      .map((l): QueuedLetter => ({ id: l.id, key: l.idempotency_key, payload: l.payload, attempts: l.attempts })),
  };
}

/**
 * Runs a Simphony connection now, through the simphony-pull function, as the
 * signed-in administrator. Returns what happened, in words.
 */
export async function runSimphonyNow(connectionId: string): Promise<string> {
  const { data, error } = await requireSupabase().functions.invoke("simphony-pull", { body: { connectionId } });
  if (error) fail("runSimphonyNow", error);
  const r = (data as any)?.results?.[0];
  if (!r) throw new Error("the run returned nothing");
  if (r.outcome === "NOT_STARTED" || r.outcome === "FAILED") throw new Error(r.error ?? "the run failed");
  return `${r.applied} days applied, ${r.skipped} already there, ${r.parked} could not be`;
}

/** Runs a weather or calendar feed now, through feeds-pull (0272), as the signed-in administrator. */
export async function runFeedNow(connectionId: string): Promise<string> {
  const { data, error } = await requireSupabase().functions.invoke("feeds-pull", { body: { connectionId } });
  if (error) fail("runFeedNow", error);
  const r = (data as any)?.results?.[0];
  if (!r) throw new Error("the run returned nothing");
  if (r.outcome === "NOT_STARTED" || r.outcome === "FAILED") throw new Error(r.error ?? "the run failed");
  const unreadable = Array.isArray(r.unreadable) && r.unreadable.length
    ? `; ${r.unreadable.length} calendar entries could not be read (${r.unreadable[0].reason})` : "";
  return `${r.applied} brought in, ${r.skipped} already there, ${r.parked} could not be${unreadable}`;
}


// ── Who holds the keys (0282) ──────────────────────────────────────────────

export interface ConnectionAdministrator {
  id: string; userId: string; email: string | null; appointedByEmail: string | null; appointedAt: string;
  removedByEmail: string | null; removedAt: string | null;
}

export async function fetchConnectionAdministrators(): Promise<ConnectionAdministrator[]> {
  const { data, error } = await requireSupabase().from("connection_administrators").select("*").order("appointed_at", { ascending: false });
  if (error) throw new Error(error.message);
  return ((data ?? []) as any[]).map((r) => ({
    id: r.id, userId: r.user_id, email: r.user_email ?? null, appointedByEmail: r.appointed_by_email ?? null,
    appointedAt: r.appointed_at, removedByEmail: r.removed_by_email ?? null, removedAt: r.removed_at ?? null,
  }));
}

export async function amConnectionAdministrator(orgId: string): Promise<boolean> {
  const { data, error } = await requireSupabase().rpc("auth_is_connection_admin", { p_org: orgId });
  if (error) throw new Error(error.message);
  return data === true;
}

export async function appointConnectionAdministrator(orgId: string, userId: string): Promise<void> {
  const { error } = await requireSupabase().rpc("appoint_connection_administrator", { p_org: orgId, p_user: userId });
  if (error) throw new Error(error.message);
}

export async function removeConnectionAdministrator(orgId: string, userId: string): Promise<void> {
  const { error } = await requireSupabase().rpc("remove_connection_administrator", { p_org: orgId, p_user: userId });
  if (error) throw new Error(error.message);
}
