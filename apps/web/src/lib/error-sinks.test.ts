import { describe, expect, it, vi } from "vitest";
import { addErrorSink, reportError } from "./error-reporting";
import { databaseSink } from "./error-sinks";

function fakeClient(signedIn: boolean) {
  const insert = vi.fn().mockResolvedValue({ error: null });
  const client: any = {
    auth: { getSession: async () => ({ data: { session: signedIn ? {} : null } }) },
    from: vi.fn(() => ({ insert })),
  };
  return { client, insert };
}

describe("crash reports go to the venue's own database (PLT-009)", () => {
  it("writes a scrubbed report, with the path and no query string", async () => {
    const { client, insert } = fakeClient(true);
    const remove = addErrorSink(databaseSink(client, () => "/recipes/123456789"));
    reportError(new Error("failed for chef@demo.test"), "page");
    await vi.waitFor(() => expect(insert).toHaveBeenCalled());
    remove();
    expect(client.from).toHaveBeenCalledWith("client_errors");
    const row = insert.mock.calls[0][0];
    expect(row.message).toBe("failed for [email]");
    expect(row.where_seen).toBe("page");
    expect(row.path).toBe("/recipes/[number]");
  });

  it("writes nothing with nobody signed in", async () => {
    const { client, insert } = fakeClient(false);
    const remove = addErrorSink(databaseSink(client));
    reportError(new Error("x"), "page");
    await new Promise((r) => setTimeout(r, 10));
    remove();
    expect(insert).not.toHaveBeenCalled();
  });

  it("a sink that fails does not break the app or report itself", async () => {
    const bad = vi.fn(async () => { throw new Error("sink down"); });
    const remove = addErrorSink(bad);
    expect(() => reportError(new Error("y"), "page")).not.toThrow();
    await new Promise((r) => setTimeout(r, 10));
    remove();
    expect(bad).toHaveBeenCalledTimes(1);
  });
});
