// ---------------------------------------------------------------------------
// feeds-pull: brings the weather forecast and calendar events in (INT-008)
// ---------------------------------------------------------------------------
// Called as simphony-pull is: by an administrator from Connections → "Run
// now" with their own token and { connectionId }, so 0224's and 0272's
// "only an administrator of this venue" apply unchanged; or by the scheduler
// with the service role and no body, for every active feed.
//
// MET Norway's terms ask that a server identify itself with a contact. That
// is a deployment's own (WEATHER_USER_AGENT, e.g. "VenueOS/1.0 ops@venue.example"),
// never a person's address written into the code; without it, neither feed
// sends a request and the run fails saying so.
//
// Not yet executed against a running function: type-checked only.
//
// Schedule it every three hours at an odd minute, never on the hour (the
// provider's terms): the forecast outside the Nordic area is updated every
// six hours, and half that interval is the shortest it asks us to wait.
// ---------------------------------------------------------------------------

import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { runAdapter, type QueuedLetter, type RunLog } from "../_shared/integration-runner.ts";
import { metNoProvider, weatherAdapter } from "../_shared/weather.ts";
import { icsAdapter, MAX_FEED_BYTES } from "../_shared/events-ics.ts";

const url = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
const userAgent = Deno.env.get("WEATHER_USER_AGENT") ?? "";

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

/*
 * Reads at most a megabyte and one byte of a calendar, so the adapter's size
 * check refuses an oversized feed without the whole of it ever being held.
 */
async function cappedFetch(u: string, init?: { headers?: Record<string, string>; redirect?: "error" }) {
  const res = await fetch(u, init);
  return {
    status: res.status,
    async text() {
      const reader = res.body?.getReader();
      if (!reader) return "";
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (size <= MAX_FEED_BYTES) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        size += value.byteLength;
      }
      await reader.cancel().catch(() => {});
      const all = new Uint8Array(size);
      let at = 0;
      for (const c of chunks) { all.set(c, at); at += c.byteLength; }
      return new TextDecoder().decode(all);
    },
  };
}

type Connection = { id: string; org_id: string; provider: string; settings: any };

async function timeZoneOf(service: SupabaseClient, org: string): Promise<string> {
  const { data } = await service.from("organizations").select("timezone").eq("id", org).maybeSingle();
  return (data?.timezone as string | undefined) || "UTC";
}

async function pull(caller: SupabaseClient, service: SupabaseClient, c: Connection) {
  const timeZone = await timeZoneOf(service, c.org_id);
  const rpc = async (fn: string, args: Record<string, unknown>) => {
    const { error } = await caller.rpc(fn, args);
    if (error) throw new Error(error.message);
  };

  if (c.provider === "WEATHER_METNO") {
    const { data: held } = await service.from("weather_days").select("source_last_modified")
      .eq("connection_id", c.id).order("fetched_at", { ascending: false }).limit(1).maybeSingle();
    const provider = metNoProvider({
      lat: Number(c.settings?.lat), lon: Number(c.settings?.lon), timeZone, userAgent,
      ifModifiedSince: held?.source_last_modified ?? null,
      fetch: (u, init) => fetch(u, init),
    });
    return runAdapter(weatherAdapter(provider, (d) => rpc("record_weather_day", {
      p_connection: c.id, p_on_date: d.date, p_temp_min: d.tempMinC, p_temp_max: d.tempMaxC,
      p_precipitation: d.precipitationMm, p_symbol: d.symbol, p_issued_at: d.issuedAt, p_last_modified: d.lastModified,
    })), runLog(caller, c.id));
  }

  let unreadable: { uid: string | null; reason: string }[] = [];
  let seen: string[] | null = null;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const summary = await runAdapter(icsAdapter({
    url: String(c.settings?.url ?? ""), timeZone, userAgent, today,
    fetch: cappedFetch,
    record: (e) => rpc("record_feed_event", { p_connection: c.id, p_uid: e.uid, p_on_date: e.date, p_name: e.name || null, p_cancelled: e.cancelled }),
    onSkipped: (s) => { unreadable = s; },
    onParsed: (u) => { seen = u; },
  }), runLog(caller, c.id));
  // Only after a pull that read the calendar: a failed fetch must never be
  // taken as "the calendar is empty" and clear every event.
  let reconciled: unknown = null;
  if (seen !== null && summary.outcome !== "FAILED") {
    const { data, error: e } = await caller.rpc("reconcile_feed_events", { p_connection: c.id, p_seen: seen, p_today: today });
    reconciled = e ? { error: e.message } : data;
  }
  // Entries the calendar had that could not be read, by reason: the run
  // says so rather than dropping them.
  return { ...summary, unreadable, reconciled };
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

  let query = caller.from("integration_connections").select("id, org_id, provider, settings")
    .in("provider", ["WEATHER_METNO", "EVENTS_ICS"]).eq("active", true);
  if (connectionId) query = query.eq("id", connectionId);
  else if (!asScheduler) return reply({ error: "say which connection" }, 400);
  const { data: connections, error } = await query;
  if (error) return reply({ error: error.message }, 500);
  if (!connections?.length) return reply({ error: "no such active weather or calendar feed" }, 404);

  const results = [];
  for (const c of connections as Connection[]) {
    try {
      results.push({ connectionId: c.id, ...(await pull(caller, service, c)) });
    } catch (err) {
      results.push({ connectionId: c.id, outcome: "NOT_STARTED", error: err instanceof Error ? err.message : String(err) });
    }
  }
  return reply({ results });
});
