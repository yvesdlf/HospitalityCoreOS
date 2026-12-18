import { describe, it, expect } from "vitest";
import { MemoryRunLog, runAdapter } from "../integration-runner";
import { adapterContract, failingApply } from "./adapter-contract";
import {
  closedDays, fetchMenuItemDay, simphonyAdapter, simphonySignIn, sumDay, type SimphonyDay, type SimphonySettings,
} from "./simphony";

/*
 * A stand-in for Oracle's BI API, written from the 20.1 documentation. It is
 * strict where the documentation is: no cookie from authorize, no sign-in; a
 * verifier that does not hash to the challenge, no token; anything but the
 * id_token as the bearer, no data. A client that cut a corner would pass a
 * lenient mock and fail against Oracle.
 */
const SETTINGS: SimphonySettings = {
  authHost: "https://demo-idm.oracle.test/", appHost: "https://demo.oracle.test",
  org: "demo", clientId: "client-1", username: "hcos-api", locRef: "101",
};
const PASSWORD = "pw-1";

function b64url(bytes: Uint8Array) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

interface Mock {
  fetch: Parameters<typeof simphonyAdapter>[0]["fetch"];
  calls: string[];
  days: Record<string, unknown>;
  status: Record<string, number>;
  expired?: boolean;
}

function oracle(days: Record<string, unknown> = {}): Mock {
  const m: Mock = { calls: [], days, status: {}, fetch: null as never };
  let challenge = "";
  const session = "sess-" + Math.random().toString(36).slice(2);
  const res = (status: number, body: unknown, cookie?: string) => ({
    ok: status >= 200 && status < 300, status,
    headers: { get: (n: string) => (n.toLowerCase() === "set-cookie" ? cookie ?? null : null) },
    text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
  });
  m.fetch = async (url, init = {}) => {
    const u = new URL(url);
    const h = Object.fromEntries(Object.entries(init.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
    m.calls.push(`${init.method ?? "GET"} ${u.host}${u.pathname}`);
    const forced = m.status[u.pathname];
    if (forced) return res(forced, { title: "forced" });

    if (u.host === "demo-idm.oracle.test" && u.pathname === "/oidc-provider/v1/oauth2/authorize") {
      const q = u.searchParams;
      if (q.get("response_type") !== "code" || q.get("client_id") !== "client-1" || q.get("scope") !== "openid"
        || q.get("redirect_uri") !== "apiaccount://callback" || q.get("code_challenge_method") !== "S256") {
        return res(400, "bad authorize");
      }
      challenge = q.get("code_challenge")!;
      return res(200, "", `JSESSIONID=${session}; Path=/; HttpOnly, state=xyz; Path=/`);
    }
    if (u.host === "demo-idm.oracle.test" && u.pathname === "/oidc-provider/v1/oauth2/signin") {
      if (!h.cookie?.includes(`JSESSIONID=${session}`)) return res(400, "no session");
      const f = new URLSearchParams(init.body);
      if (m.expired) return res(200, { nextOp: "expired", success: false, error: "You must change your password." });
      if (f.get("username") !== "hcos-api" || f.get("password") !== PASSWORD || f.get("orgname") !== "demo") {
        return res(401, { status: 401, message: "Invalid credentials.", code: "AUTHENTICATION_INVALID" });
      }
      return res(200, { nextOp: "redirect", success: true, redirectUrl: "apiaccount://callback?code=auth-code-1" });
    }
    if (u.host === "demo-idm.oracle.test" && u.pathname === "/oidc-provider/v1/oauth2/token") {
      if (!h.cookie?.includes(`JSESSIONID=${session}`)) return res(400, "no session");
      const f = new URLSearchParams(init.body);
      const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(f.get("code_verifier") ?? "")));
      if (f.get("grant_type") !== "authorization_code" || f.get("code") !== "auth-code-1"
        || f.get("client_id") !== "client-1" || b64url(digest) !== challenge) {
        return res(401, { status: 401, message: "AUTHENTICATION_CODE_NOT_FOUND", code: "RECORD_NOT_FOUND" });
      }
      return res(200, { access_token: "not-used", token_type: "Bearer", expires_in: "1209600", id_token: "id-1", refresh_token: "r-1" });
    }
    if (u.host === "demo.oracle.test" && u.pathname === "/bi/v1/demo/getMenuItemDailyTotals") {
      if (h.authorization !== "Bearer id-1") return res(401, "bad token");
      const body = JSON.parse(init.body ?? "{}");
      if (body.locRef !== "101") return res(404, "no such location");
      return res(200, m.days[body.busDt] ?? { locRef: "101", busDt: body.busDt, revenueCenters: [] });
    }
    return res(404, `nothing at ${u.host}${u.pathname}`);
  };
  return m;
}

// Shaped as the documentation's sample: two revenue centres, one item at two price levels.
const DAY_1 = {
  locRef: "101", busDt: "2026-12-12",
  revenueCenters: [
    { rvcNum: 1, menuItems: [
      { miNum: 5001, prcLvlNum: 1, slsTtl: 180.5, slsCnt: 2, rtnCnt: 0, dscTtl: -10, vatTtl: 16.409091 },
      { miNum: 5001, prcLvlNum: 2, slsTtl: 0.1, slsCnt: 1 },
      { miNum: 5002, prcLvlNum: 1, slsTtl: 45, slsCnt: 3 },
    ] },
    { rvcNum: 2, menuItems: [{ miNum: 5001, prcLvlNum: 1, slsTtl: 0.2, slsCnt: 1, rtnCnt: 1 }] },
  ],
};
const DAY_2 = { locRef: "101", busDt: "2026-12-13", revenueCenters: [{ rvcNum: 1, menuItems: [{ miNum: 5002, prcLvlNum: 1, slsTtl: 30, slsCnt: 2 }] }] };

describe("Simphony sign-in", () => {
  it("goes authorize, sign-in, token on the authentication host, keeping the session cookie", async () => {
    const m = oracle();
    expect(await simphonySignIn(SETTINGS, PASSWORD, m.fetch)).toBe("id-1");
    expect(m.calls).toEqual([
      "GET demo-idm.oracle.test/oidc-provider/v1/oauth2/authorize",
      "POST demo-idm.oracle.test/oidc-provider/v1/oauth2/signin",
      "POST demo-idm.oracle.test/oidc-provider/v1/oauth2/token",
    ]);
  });

  it("is refused with a wrong password, and says so", async () => {
    await expect(simphonySignIn(SETTINGS, "wrong", oracle().fetch)).rejects.toThrow(/sign-in: Oracle answered 401/);
  });

  it("says plainly when Oracle's 60-day password has expired", async () => {
    const m = oracle();
    m.expired = true;
    await expect(simphonySignIn(SETTINGS, PASSWORD, m.fetch)).rejects.toThrow(/password has expired/);
  });

  it("fails the token step if the verifier does not match the challenge", async () => {
    const m = oracle();
    await expect(simphonySignIn(SETTINGS, PASSWORD, m.fetch, { verifier: "a".repeat(43), challenge: "not-the-hash" }))
      .rejects.toThrow(/token/);
  });

  it("marks a 503 as worth retrying and a 400 as not", async () => {
    const m = oracle();
    m.status["/oidc-provider/v1/oauth2/authorize"] = 503;
    await expect(simphonySignIn(SETTINGS, PASSWORD, m.fetch)).rejects.toMatchObject({ transient: true });
    m.status["/oidc-provider/v1/oauth2/authorize"] = 400;
    await expect(simphonySignIn(SETTINGS, PASSWORD, m.fetch)).rejects.not.toMatchObject({ transient: true });
  });
});

describe("Simphony daily item totals", () => {
  it("asks the application host with the id_token, and sums an item across revenue centres and price levels", async () => {
    const m = oracle({ "2026-12-12": DAY_1 });
    const day = await fetchMenuItemDay(SETTINGS, "id-1", "2026-12-12", m.fetch);
    expect(m.calls).toEqual(["POST demo.oracle.test/bi/v1/demo/getMenuItemDailyTotals"]);
    expect(day.revenueCenters).toBe(2);
    expect(day.lines).toEqual([
      { miNum: 5001, slsCnt: 4, rtnCnt: 1, slsTtl: 180.8, dscTtl: -10, vatTtl: 16.409091 },
      { miNum: 5002, slsCnt: 3, rtnCnt: 0, slsTtl: 45, dscTtl: 0, vatTtl: 0 },
    ]);
  });

  it("does not carry binary-float noise into the figures", () => {
    const d = sumDay("101", "x", { revenueCenters: [{ rvcNum: 1, menuItems: [
      { miNum: 1, slsCnt: 1, slsTtl: 0.1 }, { miNum: 1, slsCnt: 1, slsTtl: 0.2 },
    ] }] });
    expect(d.lines[0].slsTtl).toBe(0.3);
  });

  it("treats a day with no revenue centres as no sales, not an error", () => {
    expect(sumDay("101", "x", { locRef: "101", busDt: "x" }).lines).toEqual([]);
  });

  it("refuses an item with no number rather than inventing one", () => {
    expect(() => sumDay("101", "x", { revenueCenters: [{ rvcNum: 3, menuItems: [{ slsCnt: 1 }] }] })).toThrow(/no number/);
  });

  it("asks for the closed days before today, oldest first", () => {
    expect(closedDays("2026-03-01", 3)).toEqual(["2026-02-26", "2026-02-27", "2026-02-28"]);
  });
});

function adapterOver(m: Mock, sink: SimphonyDay[] = []) {
  return simphonyAdapter({
    settings: SETTINGS, password: PASSWORD, dates: ["2026-12-11", "2026-12-12", "2026-12-13"], fetch: m.fetch,
    importDay: async (d) => { sink.push(d); },
  });
}

adapterContract("SIMPHONY", {
  make() {
    const sink: SimphonyDay[] = [];
    return { adapter: adapterOver(oracle({ "2026-12-12": DAY_1, "2026-12-13": DAY_2 }), sink), applied: () => sink };
  },
  failing: (mode) => failingApply(adapterOver(oracle({ "2026-12-12": DAY_1, "2026-12-13": DAY_2 })), mode),
});

describe("Simphony adapter", () => {
  it("skips a day with nothing sold, and runs again without bringing anything in twice", async () => {
    const sink: SimphonyDay[] = [];
    const m = oracle({ "2026-12-12": DAY_1, "2026-12-13": DAY_2 });
    const log = new MemoryRunLog();
    const first = await runAdapter(adapterOver(m, sink), log, { sleep: async () => {} });
    expect(first.applied).toBe(2);
    expect(sink.map((d) => d.busDt)).toEqual(["2026-12-12", "2026-12-13"]);
    const second = await runAdapter(adapterOver(m, sink), log, { sleep: async () => {} });
    expect(second.applied).toBe(0);
    expect(sink).toHaveLength(2);
  });

  it("brings in a day again when Oracle's figures for it change", async () => {
    const sink: SimphonyDay[] = [];
    const days: Record<string, unknown> = { "2026-12-13": DAY_2 };
    const m = oracle(days);
    const log = new MemoryRunLog();
    await runAdapter(adapterOver(m, sink), log, { sleep: async () => {} });
    days["2026-12-13"] = { ...DAY_2, revenueCenters: [{ rvcNum: 1, menuItems: [{ miNum: 5002, slsTtl: 45, slsCnt: 3 }] }] };
    const again = await runAdapter(adapterOver(m, sink), log, { sleep: async () => {} });
    expect(again.applied).toBe(1);
    expect(sink.at(-1)!.lines[0].slsCnt).toBe(3);
  });

  it("fails the run, saying why, when Oracle refuses the sign-in", async () => {
    const m = oracle({ "2026-12-12": DAY_1 });
    const r = await runAdapter(simphonyAdapter({
      settings: SETTINGS, password: "wrong", dates: ["2026-12-12"], fetch: m.fetch, importDay: async () => {},
    }), new MemoryRunLog(), { sleep: async () => {} });
    expect(r.outcome).toBe("FAILED");
    expect(r.error).toMatch(/Invalid credentials/);
  });
});
