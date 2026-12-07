import { describe, expect, it } from "vitest";
import { CORRELATION_HEADER, withObservability } from "./observability";

function run(handler: Parameters<typeof withObservability>[1], headers: Record<string, string> = {}) {
  const lines: Record<string, unknown>[] = [];
  const fn = withObservability("test", handler, (l) => lines.push(JSON.parse(l)));
  return fn(new Request("https://fn.test/", { headers })).then((res) => ({ res, lines }));
}

describe("withObservability", () => {
  it("echoes a valid incoming correlation ID and logs with it", async () => {
    const { res, lines } = await run(() => new Response("ok"), { [CORRELATION_HEADER]: "abc12345-def" });
    expect(res.headers.get(CORRELATION_HEADER)).toBe("abc12345-def");
    expect(lines.every((l) => l.correlationId === "abc12345-def")).toBe(true);
  });

  it("replaces a malformed correlation ID", async () => {
    const { res } = await run(() => new Response("ok"), { [CORRELATION_HEADER]: "x {\"level\":\"forged\"}" });
    expect(res.headers.get(CORRELATION_HEADER)).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("turns a thrown error into a 500 without leaking the message", async () => {
    const { res, lines } = await run(() => { throw new Error("db password wrong"); });
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toBe("internal_error");
    expect(JSON.stringify(body)).not.toContain("password");
    expect(lines.some((l) => l.level === "error" && l.message === "db password wrong")).toBe(true);
  });

  it("logs status and duration for every request", async () => {
    const { lines } = await run(() => new Response("nope", { status: 404 }));
    expect(lines.at(-1)).toMatchObject({ level: "info", status: 404, fn: "test" });
  });
});
