// ---------------------------------------------------------------------------
// Fetch one public web page for recipe import (AI-004)
// ---------------------------------------------------------------------------
// A browser cannot read another site's page (CORS), so the import asks this
// function. A server that fetches whatever address it is given can be aimed
// at the network it sits in: the database, the metadata service, a router's
// admin page. So:
//
//   - signed-in members of a venue only;
//   - http and https only, on ports 80 and 443 or the URL's own;
//   - the host must not be, or resolve to, a private, loopback, link-local
//     or otherwise internal address. Checked for every redirect hop, because
//     a public page that redirects to 169.254.169.254 is the classic route;
//   - 10 seconds, 2 MB, HTML only. The page comes back as text and nothing
//     on it is executed.
//
// The page is untrusted. The app reads its schema.org markup, or hands its
// text to the AI under the safety preamble that treats it as data.
// ---------------------------------------------------------------------------

import { createClient } from "jsr:@supabase/supabase-js@2";
import { privateAddress } from "../_shared/public-address.ts";

const MAX = 2 * 1024 * 1024;
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type, apikey, x-client-info" };
const reply = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json", ...cors } });

async function hostIsPublic(host: string): Promise<boolean> {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal") || !h.includes(".") && !h.includes(":")) return false;
  if (/^[\d.]+$/.test(h) || h.includes(":")) return !privateAddress(h);
  const addrs: string[] = [];
  for (const t of ["A", "AAAA"] as const) {
    try { addrs.push(...(await Deno.resolveDns(h, t))); } catch { /* none of this type */ }
  }
  return addrs.length > 0 && addrs.every((a) => !privateAddress(a));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return reply({ error: "POST only" }, 405);
  const auth = req.headers.get("authorization");
  if (!auth) return reply({ error: "not signed in" }, 401);
  const asCaller = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { authorization: auth } } });
  const { data: org } = await asCaller.rpc("auth_default_org_id");
  if (!org) return reply({ error: "no venue for this account" }, 403);

  const { url } = (await req.json().catch(() => ({}))) as { url?: string };
  let target: URL;
  try { target = new URL(String(url ?? "")); } catch { return reply({ error: "that is not a web address" }, 400); }

  for (let hop = 0; hop < 4; hop++) {
    if (!["http:", "https:"].includes(target.protocol) || target.username || target.password) return reply({ error: "only plain http or https addresses" }, 400);
    if (target.port && !["80", "443"].includes(target.port)) return reply({ error: "only the standard web ports" }, 400);
    if (!(await hostIsPublic(target.hostname))) return reply({ error: "that address is not a public web page" }, 400);
    let res: Response;
    try {
      res = await fetch(target, { redirect: "manual", signal: AbortSignal.timeout(10000), headers: { "user-agent": "HospitalityCoreOS-recipe-import", accept: "text/html,application/xhtml+xml" } });
    } catch { return reply({ error: "the page could not be reached" }, 502); }
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      target = new URL(res.headers.get("location")!, target);
      continue;
    }
    if (!res.ok) return reply({ error: `the page answered ${res.status}` }, 502);
    const type = res.headers.get("content-type") ?? "";
    if (!/text\/html|application\/xhtml/i.test(type)) return reply({ error: "that address is not a web page" }, 415);
    const reader = res.body!.getReader(); const chunks: Uint8Array[] = []; let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX) { await reader.cancel(); return reply({ error: "the page is too large" }, 413); }
      chunks.push(value);
    }
    const html = new TextDecoder().decode(chunks.reduce((a, c) => { const n = new Uint8Array(a.length + c.length); n.set(a); n.set(c, a.length); return n; }, new Uint8Array()));
    return reply({ url: target.toString(), html });
  }
  return reply({ error: "too many redirects" }, 508);
});
