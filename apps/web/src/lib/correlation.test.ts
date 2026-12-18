import { beforeEach, describe, expect, it } from "vitest";
import { CORRELATION_HEADER, correlatedFetch, lastFailedRequest, resetCorrelation } from "./correlation";
import { reportError } from "./error-reporting";

describe("correlation ids (PLT-009)", () => {
  beforeEach(resetCorrelation);

  it("stamps every request with its own id", async () => {
    const seen: string[] = [];
    const f = correlatedFetch(async (_i, init) => {
      seen.push(new Headers(init?.headers).get(CORRELATION_HEADER)!);
      return new Response("{}", { status: 200 });
    });
    await f("https://example.test/a");
    await f("https://example.test/b");
    expect(seen).toHaveLength(2);
    expect(seen[0]).toMatch(/.{8,}/);
    expect(seen[0]).not.toBe(seen[1]);
    expect(lastFailedRequest()).toBeNull();
  });

  it("keeps the caller's own headers", async () => {
    let auth: string | null = null;
    const f = correlatedFetch(async (_i, init) => {
      auth = new Headers(init?.headers).get("authorization");
      return new Response("{}");
    });
    await f("https://example.test", { headers: { authorization: "Bearer x" } });
    expect(auth).toBe("Bearer x");
  });

  it("names the failed request in the next crash report", async () => {
    let sent = "";
    const f = correlatedFetch(async (_i, init) => {
      sent = new Headers(init?.headers).get(CORRELATION_HEADER)!;
      return new Response("{}", { status: 500 });
    });
    await f("https://example.test/rpc/thing");
    expect(lastFailedRequest()?.id).toBe(sent);
    expect(reportError(new Error("boom"), "page").correlationId).toBe(sent);
  });
});
