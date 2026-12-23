// ---------------------------------------------------------------------------
// mcp: AI agents read the venue as one named person (INT-009, migration 0297)
// ---------------------------------------------------------------------------
//   POST /functions/v1/mcp
//   Authorization: Bearer hcos_agent_…
//
// The protocol and the tools are in _shared/mcp.ts (a checked copy of
// apps/web/src/engine/mcp.ts). This file does the two things that need the
// database:
//
//   1. agent_identity() turns the key into the person's claims, or a refusal.
//   2. The tool runs in a transaction as the `authenticated` role with those
//      claims and the venue's time zone, as PostgREST does for the app. The
//      claims carry hcos_agent_key, so every table refuses writes (0297), and
//      RLS decides what the person may read.
//
// It connects with SUPABASE_DB_URL rather than through PostgREST, because
// PostgREST takes identity only from a signed token and this function has no
// way to sign one for the person. The connection is privileged, so identity
// comes only from agent_identity(), never from the request. Every query the
// person's role runs is a fixed SQL text from the catalogue, with arguments
// passed as parameters.
//
// JWT verification is off for this function in config.toml: an agent has no
// Supabase session. The key is checked by agent_identity().
// ---------------------------------------------------------------------------
import { Pool } from "jsr:@db/postgres@0.19";
import { bearer, route, toolResult, unauthorised, type Json, type Step } from "../_shared/mcp.ts";

const pool = new Pool(Deno.env.get("SUPABASE_DB_URL")!, 3, true);

const reply = (s: Extract<Step, { kind: "reply" }>) =>
  new Response(s.body === undefined ? null : JSON.stringify(s.body), {
    status: s.status,
    headers: { ...(s.body === undefined ? {} : { "content-type": "application/json" }), "cache-control": "no-store", ...(s.headers ?? {}) },
  });

Deno.serve(async (req) => {
  // A browser page has no business calling this with somebody's key, and the
  // spec requires the Origin header to be checked (DNS rebinding). Agents and
  // desktop clients send none.
  if (req.headers.get("origin")) return reply({ kind: "reply", status: 403, body: { error: "not from a web page" } });

  const key = bearer(req.headers.get("authorization"));
  if (!key) return reply(unauthorised("send the venue's agent key as Authorization: Bearer") as any);

  const db = await pool.connect();
  try {
    const idn = (await db.queryObject<{ i: Record<string, any> }>("select public.agent_identity($1) as i", [key])).rows[0].i;
    if (idn.refused) {
      if (idn.key_id) await db.queryObject("select public.agent_log($1, null, null, 'REFUSED', $2, null)", [idn.key_id, idn.refused]);
      return reply(unauthorised(idn.refused) as any);
    }

    let body: unknown = null;
    try { body = await req.json(); } catch { /* route() answers a bad body */ }
    const headers: Record<string, string | null> = {};
    req.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });
    const step = route({ method: req.method, headers, body });
    if (step.kind === "reply") return reply(step);

    const plan = step.tool.plan(step.args);
    if (plan.kind === "invalid") {
      await db.queryObject("select public.agent_log($1, $2, $3::jsonb, 'REFUSED', $4, null)", [idn.key_id, step.tool.name, JSON.stringify(step.args), plan.message]);
      return Response.json(toolResult(step.id, step.modern, plan.message, true));
    }

    let data: Json, rows: number | null = null, outcome = "OK", detail: string | null = null;
    try {
      await db.queryObject("begin");
      await db.queryObject("select set_config('request.jwt.claims', $1, true) as c, set_config('timezone', $2, true) as z",
        [JSON.stringify(idn.claims), idn.timezone]);
      await db.queryObject("set local statement_timeout = '10s'");
      await db.queryObject("set local role authenticated");
      if (plan.kind === "read") {
        const r = await db.queryObject<{ rows: Json[] }>(
          `select coalesce(jsonb_agg(q), '[]'::jsonb) as rows from (${plan.sql} limit ${plan.limit + 1}) q`,
          [idn.org_id, ...plan.params]);
        const all = r.rows[0].rows as Json[];
        rows = Math.min(all.length, plan.limit);
        data = { rows: all.slice(0, plan.limit), row_count: rows, truncated: all.length > plan.limit };
      } else {
        const r = await db.queryObject<{ id: string }>("select public.agent_propose($1, $2, $3::jsonb) as id",
          [plan.proposalKind, plan.summary, JSON.stringify(plan.payload)]);
        data = { proposal_id: r.rows[0].id, status: "PENDING",
                 message: "Proposed. Nothing is posted until the person does it in the app." };
      }
      await db.queryObject("commit");
    } catch (e) {
      await db.queryObject("rollback").catch(() => {});
      // The database's own refusal, which is written for people, not a stack trace.
      outcome = /42501|permission|not allowed|refuse/i.test(String((e as any)?.fields?.code ?? "") + String((e as Error).message)) ? "REFUSED" : "ERROR";
      detail = String((e as any)?.fields?.message ?? (e as Error).message).slice(0, 500);
      data = outcome === "REFUSED" ? `Refused: ${detail}` : "The tool could not run. The call was recorded.";
    }
    await db.queryObject("select public.agent_log($1, $2, $3::jsonb, $4, $5, $6)",
      [idn.key_id, step.tool.name, JSON.stringify(step.args), outcome, detail, rows]);
    return Response.json(toolResult(step.id, step.modern, data, outcome !== "OK"));
  } finally {
    db.release();
  }
});
