import { afterEach, describe, expect, it, vi } from "vitest";
import { CORRELATION_HEADER, correlatedFetch, reportError, setReporter } from "./observability";

afterEach(() => setReporter(() => {}));

describe("correlatedFetch", () => {
  it("adds a correlation ID to every request", async () => {
    const base = vi.fn(async (_i: RequestInfo | URL, _init?: RequestInit) => new Response("ok"));
    await correlatedFetch(base as typeof fetch)("https://x.test/rest/v1/locations");
    const sent = new Headers(base.mock.calls[0][1]?.headers);
    expect(sent.get(CORRELATION_HEADER)).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("keeps a caller-supplied correlation ID", async () => {
    const base = vi.fn(async (_i: RequestInfo | URL, _init?: RequestInit) => new Response("ok"));
    await correlatedFetch(base as typeof fetch)("https://x.test/a", { headers: { [CORRELATION_HEADER]: "abc" } });
    expect(new Headers(base.mock.calls[0][1]?.headers).get(CORRELATION_HEADER)).toBe("abc");
  });

  it("reports server errors with the correlation ID and no query string", async () => {
    const seen: Record<string, unknown>[] = [];
    setReporter((_e, ctx) => seen.push(ctx));
    const base = vi.fn(async () => new Response("boom", { status: 503 }));
    await correlatedFetch(base as typeof fetch)("https://x.test/rest/v1/people?email=eq.a@b.c");
    expect(seen).toHaveLength(1);
    expect(seen[0].url).toBe("https://x.test/rest/v1/people");
    expect(seen[0].correlationId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("reports and rethrows network failures", async () => {
    const seen: unknown[] = [];
    setReporter((e) => seen.push(e));
    const base = vi.fn(async () => { throw new TypeError("offline"); });
    await expect(correlatedFetch(base as typeof fetch)("https://x.test/a")).rejects.toThrow("offline");
    expect(seen).toHaveLength(1);
  });
});

describe("reportError", () => {
  it("never throws even if the reporter does", () => {
    setReporter(() => { throw new Error("sink down"); });
    expect(() => reportError(new Error("x"))).not.toThrow();
  });
});
