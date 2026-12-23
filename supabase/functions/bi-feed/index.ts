// ---------------------------------------------------------------------------
// bi-feed: Power BI and Tableau read the venue's figures with a reporting key
// (INS-009, migration 0291).
// ---------------------------------------------------------------------------
//   GET /functions/v1/bi-feed/<sales|cost-of-goods>?from=YYYY-MM-DD&to=YYYY-MM-DD[&format=csv]
//   Authorization: Bearer hcos_bi_…
//
// JWT verification is off for this function in config.toml, because a
// reporting tool has no session. The key is checked by bi_read, not here.
// It calls bi_read with the service key, because bi_read is not open to
// anon (nothing is, before sign-in). bi_read filters by the key's own venue
// whoever calls it, and the caller's header is never forwarded to Postgres
// as a session.
// ---------------------------------------------------------------------------
import { createClient } from "jsr:@supabase/supabase-js@2";
import { readFeedRequest, refusalStatus, rowsToCsv } from "../_shared/bi-feed.ts";

const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store" } });

Deno.serve(async (req) => {
  if (req.method !== "GET") return json({ error: "GET only" }, 405);
  const parsed = readFeedRequest(req.url, req.headers.get("authorization"));
  if (!parsed.ok) return json({ error: parsed.error }, parsed.status);
  const { key, dataset, from, to, format } = parsed.request;

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await db.rpc("bi_read", { p_key: key, p_dataset: dataset, p_from: from, p_to: to });
  if (error) return json({ error: "the feed could not be read" }, 502);
  if (data?.error) return json({ error: data.error }, refusalStatus(data.error));

  if (format === "csv") {
    return new Response(rowsToCsv(data.rows ?? [], dataset), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "cache-control": "no-store",
        // A cut-short answer says so in a header too, since CSV has nowhere else to put it.
        "x-hcos-truncated": String(Boolean(data.truncated)),
        "x-hcos-row-count": String(data.row_count ?? 0),
      },
    });
  }
  return json(data);
});
