/* global URL, URLSearchParams, process, console */
// A stand-in for Oracle's BI API, for the browser test of a Simphony run.
// Strict in the same places as the unit tests' stand-in (simphony.test.ts):
// the session cookie, the PKCE challenge and the id_token as the bearer.
// One port serves both hosts: /oidc-provider/... and /bi/v1/...
//
//   node tests/fixtures/mock-simphony.mjs 55399
import { createServer } from "node:http";
import { createHash } from "node:crypto";

export const MOCK_PASSWORD = "mock-api-password";
export const MOCK_DAYS = {
  // Two of the three closed days the function asks for have sales.
  offsets: { 1: [{ miNum: 154901, prcLvlNum: 1, slsTtl: 120, slsCnt: 4, rtnCnt: 1 }, { miNum: 154902, prcLvlNum: 1, slsTtl: 30, slsCnt: 2 }],
             2: [{ miNum: 154901, prcLvlNum: 1, slsTtl: 60, slsCnt: 2 }] },
};

export function startMockSimphony(port) {
  let challenge = "";
  const session = `sess-${Date.now()}`;
  const b64url = (buf) => buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      const u = new URL(req.url, "http://x");
      const send = (status, json, cookie) => {
        res.writeHead(status, { "content-type": "application/json", ...(cookie ? { "set-cookie": cookie } : {}) });
        res.end(typeof json === "string" ? json : JSON.stringify(json));
      };
      const cookie = req.headers.cookie ?? "";
      if (u.pathname === "/oidc-provider/v1/oauth2/authorize") {
        if (u.searchParams.get("code_challenge_method") !== "S256") return send(400, "S256 only");
        challenge = u.searchParams.get("code_challenge");
        return send(200, "", [`JSESSIONID=${session}; Path=/`]);
      }
      if (u.pathname === "/oidc-provider/v1/oauth2/signin") {
        if (!cookie.includes(session)) return send(400, "no session");
        const f = new URLSearchParams(body);
        if (f.get("password") !== MOCK_PASSWORD) return send(401, { status: 401, message: "Invalid credentials.", code: "AUTHENTICATION_INVALID" });
        return send(200, { nextOp: "redirect", success: true, redirectUrl: "apiaccount://callback?code=c1" });
      }
      if (u.pathname === "/oidc-provider/v1/oauth2/token") {
        if (!cookie.includes(session)) return send(400, "no session");
        const f = new URLSearchParams(body);
        if (b64url(createHash("sha256").update(f.get("code_verifier") ?? "").digest()) !== challenge || f.get("code") !== "c1") {
          return send(401, { status: 401, message: "AUTHENTICATION_CODE_NOT_FOUND", code: "RECORD_NOT_FOUND" });
        }
        return send(200, { id_token: "mock-id", refresh_token: "r", expires_in: "1209600", token_type: "Bearer" });
      }
      if (/^\/bi\/v1\/[^/]+\/getMenuItemDailyTotals$/.test(u.pathname)) {
        if (req.headers.authorization !== "Bearer mock-id") return send(401, "bad token");
        const { locRef, busDt } = JSON.parse(body || "{}");
        const today = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z");
        const offset = Math.round((today - new Date(busDt + "T00:00:00Z")) / 86400000);
        const items = MOCK_DAYS.offsets[offset];
        return send(200, { locRef, busDt, revenueCenters: items ? [{ rvcNum: 1, menuItems: items }] : [] });
      }
      send(404, `nothing at ${u.pathname}`);
    });
  });
  return new Promise((resolve) => server.listen(port, "0.0.0.0", () => resolve(server)));
}

if (process.argv[1]?.endsWith("mock-simphony.mjs")) {
  const port = Number(process.argv[2] ?? 55399);
  await startMockSimphony(port);
  console.log(`mock Simphony on ${port}`);
}
