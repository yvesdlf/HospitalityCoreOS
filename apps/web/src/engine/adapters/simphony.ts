// ---------------------------------------------------------------------------
// Oracle Simphony: daily item sales from the Reporting and Analytics BI API (INT-003)
// ---------------------------------------------------------------------------
// From Oracle's BI API 20.1 documentation (back-office/20.1/biapi):
//
//   sign-in, on the authentication host, keeping cookies throughout
//     GET  /oidc-provider/v1/oauth2/authorize   response_type=code, client_id,
//          scope=openid, redirect_uri=apiaccount://callback,
//          code_challenge (S256), code_challenge_method=S256
//     POST /oidc-provider/v1/oauth2/signin      username, password, orgname
//          → { success, redirectUrl: "apiaccount://callback?code=…" }
//     POST /oidc-provider/v1/oauth2/token       grant_type=authorization_code,
//          client_id, code_verifier, code, scope=openid, redirect_uri
//          → { id_token, refresh_token, expires_in }
//   data, on the application host, as Bearer <id_token> (not access_token)
//     POST /bi/v1/{org}/getMenuItemDailyTotals  { locRef, busDt }
//          → { revenueCenters: [{ rvcNum, menuItems: [{ miNum, prcLvlNum,
//              slsTtl, slsCnt, rtnCnt, dscTtl, vatTtl, … }] }] }
//
// Signed in afresh on every run rather than keeping tokens: a run is daily,
// a token lasts 14 days, and a stored refresh token would be a second secret
// to keep safe for no gain. Oracle's API password expires after 60 days,
// which surfaces here as a failed run saying so.
//
// Never tried against a live Simphony: the tests run against a stand-in
// server written from the documentation above. Field signs (is a discount
// negative?) are carried as Oracle sends them, not interpreted.
//
// No imports beyond types, on purpose: the scheduled function runs this file
// under Deno, from a checked copy (supabase/functions/_shared).
// ---------------------------------------------------------------------------

import type { Adapter } from "../integration-runner";

export interface SimphonySettings {
  /** Authentication server, e.g. https://example-idm.oracleindustry.com */
  authHost: string;
  /** Application server, the Reporting and Analytics host. */
  appHost: string;
  /** Enterprise short name: the orgname at sign-in and {org} in the path. */
  org: string;
  clientId: string;
  username: string;
  locRef: string;
}

/** One menu item's day, summed over revenue centres, price levels and order types. */
export interface SimphonyItemLine {
  miNum: number;
  slsCnt: number;
  rtnCnt: number;
  slsTtl: number;
  dscTtl: number;
  vatTtl: number;
}

export interface SimphonyDay {
  locRef: string;
  busDt: string;
  revenueCenters: number;
  lines: SimphonyItemLine[];
}

type Fetch = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) =>
  Promise<{ ok: boolean; status: number; headers: { get(name: string): string | null }; text(): Promise<string> }>;

const REDIRECT = "apiaccount://callback";

/** Errors worth trying again (a 429 or a 5xx); the runner retries these. */
class SimphonyTransient extends Error {
  readonly transient = true;
}

function base64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function pkcePair(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))) {
  const verifier = base64url(random(32));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  return { verifier, challenge: base64url(digest) };
}

/** The cookies sign-in sets, kept by name and sent back on the next call. */
class CookieJar {
  private jar = new Map<string, string>();
  take(setCookie: string | null) {
    if (!setCookie) return;
    // Several cookies may arrive folded into one header, separated by commas
    // that are not inside an Expires date.
    for (const part of setCookie.split(/,(?=\s*[^;,=\s]+=)/)) {
      const [pair] = part.trim().split(";");
      const i = pair.indexOf("=");
      if (i > 0) this.jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
    }
  }
  header(): Record<string, string> {
    return this.jar.size ? { cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join("; ") } : {};
  }
}

const form = (o: Record<string, string>) => new URLSearchParams(o).toString();
const trimHost = (h: string) => h.trim().replace(/\/+$/, "");

async function failed(step: string, res: { status: number; text(): Promise<string> }): Promise<never> {
  const body = (await res.text().catch(() => "")).slice(0, 300);
  const msg = `${step}: Oracle answered ${res.status}${body ? ` (${body})` : ""}`;
  if (res.status === 429 || res.status >= 500) throw new SimphonyTransient(msg);
  throw new Error(msg);
}

export async function simphonySignIn(s: SimphonySettings, password: string, fetchFn: Fetch,
  pkce?: { verifier: string; challenge: string }): Promise<string> {
  const { verifier, challenge } = pkce ?? await pkcePair();
  const host = trimHost(s.authHost);
  const jar = new CookieJar();

  const authorize = await fetchFn(`${host}/oidc-provider/v1/oauth2/authorize?${form({
    response_type: "code", client_id: s.clientId, scope: "openid", redirect_uri: REDIRECT,
    code_challenge: challenge, code_challenge_method: "S256",
  })}`, { method: "GET", headers: {} });
  if (!authorize.ok) await failed("sign-in (authorize)", authorize);
  jar.take(authorize.headers.get("set-cookie"));

  const signin = await fetchFn(`${host}/oidc-provider/v1/oauth2/signin`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", ...jar.header() },
    body: form({ username: s.username, password, orgname: s.org }),
  });
  if (!signin.ok) await failed("sign-in", signin);
  jar.take(signin.headers.get("set-cookie"));
  const said = JSON.parse(await signin.text()) as { success?: boolean; nextOp?: string; redirectUrl?: string; error?: string };
  if (said.nextOp === "expired") throw new Error("Oracle says the API account's password has expired; set a new one in Reporting and Analytics and here");
  const code = said.success && said.redirectUrl ? new URL(said.redirectUrl.replace(/^apiaccount:/, "https:")).searchParams.get("code") : null;
  if (!code) throw new Error(`sign-in was refused${said.error ? `: ${said.error}` : ""}`);

  const token = await fetchFn(`${host}/oidc-provider/v1/oauth2/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", ...jar.header() },
    body: form({ scope: "openid", grant_type: "authorization_code", client_id: s.clientId,
      code_verifier: verifier, code, redirect_uri: REDIRECT }),
  });
  if (!token.ok) await failed("sign-in (token)", token);
  const t = JSON.parse(await token.text()) as { id_token?: string };
  if (!t.id_token) throw new Error("Oracle returned no id_token");
  return t.id_token;
}

/** Sums one day's response to one line per menu item. */
export function sumDay(locRef: string, busDt: string, json: any): SimphonyDay {
  const byItem = new Map<number, SimphonyItemLine>();
  const rvcs = Array.isArray(json?.revenueCenters) ? json.revenueCenters : [];
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  for (const rvc of rvcs) {
    for (const mi of Array.isArray(rvc?.menuItems) ? rvc.menuItems : []) {
      if (typeof mi?.miNum !== "number") throw new Error(`a menu item in revenue centre ${rvc?.rvcNum} has no number`);
      const line = byItem.get(mi.miNum) ?? { miNum: mi.miNum, slsCnt: 0, rtnCnt: 0, slsTtl: 0, dscTtl: 0, vatTtl: 0 };
      // Sums in cents-safe steps: amounts arrive as binary floats already, so
      // round once at the end rather than carry 0.1 + 0.2 into the database.
      line.slsCnt += n(mi.slsCnt);
      line.rtnCnt += n(mi.rtnCnt);
      line.slsTtl += n(mi.slsTtl);
      line.dscTtl += n(mi.dscTtl);
      line.vatTtl += n(mi.vatTtl);
      byItem.set(mi.miNum, line);
    }
  }
  const round = (v: number, dp: number) => Math.round(v * 10 ** dp) / 10 ** dp;
  const lines = [...byItem.values()]
    .map((l) => ({ ...l, slsTtl: round(l.slsTtl, 5), dscTtl: round(l.dscTtl, 5), vatTtl: round(l.vatTtl, 6) }))
    .sort((a, b) => a.miNum - b.miNum);
  return { locRef, busDt, revenueCenters: rvcs.length, lines };
}

export async function fetchMenuItemDay(s: SimphonySettings, idToken: string, busDt: string, fetchFn: Fetch): Promise<SimphonyDay> {
  const res = await fetchFn(`${trimHost(s.appHost)}/bi/v1/${encodeURIComponent(s.org)}/getMenuItemDailyTotals`, {
    method: "POST",
    headers: { authorization: `Bearer ${idToken}`, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ locRef: s.locRef, busDt, applicationName: "HCOS" }),
  });
  if (!res.ok) await failed(`item sales for ${busDt}`, res);
  return sumDay(s.locRef, busDt, JSON.parse(await res.text()));
}

/** FNV-1a, 32-bit: a stable fingerprint of a day's figures, so a corrected day is a new item. */
function fingerprint(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

export function simphonyKey(day: SimphonyDay): string {
  return `simphony:${day.locRef}:${day.busDt}:${fingerprint(JSON.stringify(day.lines))}`;
}

/** The business dates to ask for: the last `daysBack` closed days, oldest first. */
export function closedDays(today: string, daysBack: number): string[] {
  const out: string[] = [];
  const base = new Date(`${today}T00:00:00Z`);
  for (let i = daysBack; i >= 1; i--) {
    const d = new Date(base);
    d.setUTCDate(d.getUTCDate() - i);
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

export function simphonyAdapter(opts: {
  settings: SimphonySettings;
  password: string;
  dates: string[];
  fetch: Fetch;
  importDay: (day: SimphonyDay) => Promise<void>;
}): Adapter<SimphonyDay> {
  return {
    provider: "SIMPHONY",
    async pull() {
      const token = await simphonySignIn(opts.settings, opts.password, opts.fetch);
      const days: SimphonyDay[] = [];
      for (const busDt of opts.dates) days.push(await fetchMenuItemDay(opts.settings, token, busDt, opts.fetch));
      // A day with nothing sold is not news, and not a day to write.
      return days.filter((d) => d.lines.length > 0);
    },
    keyOf: simphonyKey,
    apply: (day) => opts.importDay(day),
    revive(payload) {
      const p = payload as Partial<SimphonyDay>;
      if (typeof p?.busDt !== "string" || typeof p.locRef !== "string" || !Array.isArray(p.lines)) {
        throw new Error("not a Simphony day");
      }
      return { locRef: p.locRef, busDt: p.busDt, revenueCenters: p.revenueCenters ?? 0, lines: p.lines };
    },
  };
}
