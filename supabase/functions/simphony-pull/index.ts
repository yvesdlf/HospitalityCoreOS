// ---------------------------------------------------------------------------
// simphony-pull: brings yesterday's item sales in from Oracle Simphony (INT-003)
// ---------------------------------------------------------------------------
// Called two ways:
//
//   by an administrator, from Connections → "Run now", with their own token
//   and { connectionId }. The run log and the import are called as them, so
//   0224's "only an administrator of this venue" applies exactly as it does
//   in the browser; this function adds no permission of its own.
//
//   by the scheduler, with the service role and no body: every active
//   Simphony connection, one after another.
//
// The credential is read with the service role in both cases, because no
// browser token may read it (0224). It is used for the sign-in and kept
// nowhere.
//
// The engine is a generated copy (scripts/sync-edge-engine.mjs); the same
// runner and adapter run in the browser's tests.
// ---------------------------------------------------------------------------

import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { runAdapter, type QueuedLetter, type RunLog } from "../_shared/integration-runner.ts";
import { closedDays, simphonyAdapter, type SimphonySettings } from "../_shared/simphony.ts";

const url = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function runLog(db: SupabaseClient, connectionId: string): RunLog {
  async function call<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    const { data, error } = await db.rpc(fn, args);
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

function settingsOf(raw: Record<string, string>): SimphonySettings {
  const need = ["auth_host", "host", "org", "client_id", "username", "loc_ref"];
  const missing = need.filter((k) => !raw?.[k]);
  if (missing.length) throw new Error(`the connection is missing ${missing.join(", ")}`);
  // The password goes to auth_host, so it goes over https. Plain http only to
  // the machine's own test hosts, which do not exist on the hosted platform.
  for (const k of ["auth_host", "host"]) {
    const u = new URL(raw[k]);
    const local = ["host.docker.internal", "localhost", "127.0.0.1"].includes(u.hostname);
    if (u.protocol !== "https:" && !(u.protocol === "http:" && local)) {
      throw new Error(`${k} must be an https address`);
    }
  }
  return {
    authHost: raw.auth_host, appHost: raw.host, org: raw.org,
    clientId: raw.client_id, username: raw.username, locRef: raw.loc_ref,
  };
}

async function pull(caller: SupabaseClient, service: SupabaseClient, connection: { id: string; settings: any }) {
  const { data: password, error } = await service.rpc("integration_secret", { p_connection: connection.id });
  if (error) throw new Error(error.message);
  if (!password) throw new Error("no password is set for this connection");
  const daysBack = Math.min(14, Math.max(1, Number(connection.settings?.days_back ?? 3)));
  const today = new Date().toISOString().slice(0, 10);

  const adapter = simphonyAdapter({
    settings: settingsOf(connection.settings),
    password: password as string,
    dates: closedDays(today, daysBack),
    fetch: (u, init) => fetch(u, init),
    importDay: async (day) => {
      const { error: e } = await caller.rpc("import_pos_item_sales", {
        p_connection: connection.id, p_business_date: day.busDt, p_lines: day.lines,
      });
      if (e) throw new Error(e.message);
    },
  });
  return runAdapter(adapter, runLog(caller, connection.id));
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return reply({ error: "POST only" }, 405);
  const auth = req.headers.get("authorization") ?? "";
  if (!auth) return reply({ error: "not signed in" }, 401);

  const service = createClient(url, serviceKey, { auth: { persistSession: false } });
  const asScheduler = auth === `Bearer ${serviceKey}`;
  const caller = asScheduler
    ? service
    : createClient(url, anonKey, { global: { headers: { authorization: auth } }, auth: { persistSession: false } });
  const { connectionId } = await req.json().catch(() => ({} as { connectionId?: string }));

  // The caller's own read decides what they may name: RLS shows an
  // administrator their venue's connections and nobody else anything.
  let query = caller.from("integration_connections").select("id, settings").eq("provider", "SIMPHONY").eq("active", true);
  if (connectionId) query = query.eq("id", connectionId);
  else if (!asScheduler) return reply({ error: "say which connection" }, 400);
  const { data: connections, error } = await query;
  if (error) return reply({ error: error.message }, 500);
  if (!connections?.length) return reply({ error: "no such active Simphony connection" }, 404);

  const results = [];
  for (const c of connections) {
    try {
      results.push({ connectionId: c.id, ...(await pull(caller, service, c)) });
    } catch (err) {
      // Before a run could start (no password, already running, refused):
      // nothing was written, so the answer is the only record.
      results.push({ connectionId: c.id, outcome: "NOT_STARTED", error: err instanceof Error ? err.message : String(err) });
    }
  }
  return reply({ results });
});
