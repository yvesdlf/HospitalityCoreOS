import { describe, expect, it, vi } from "vitest";
import { askVenue, type VenueDeps, type VenueRoute } from "./venue";
import { AiError } from "./types";

const route = (name: string, runsIn: "BROWSER" | "SERVER"): VenueRoute =>
  ({ linkId: name, provider: runsIn === "BROWSER" ? "AI_OLLAMA" : "AI_ANTHROPIC", name, model: "m", baseUrl: null, hasKey: true, runsIn });
const ok = (text: string) => ({ text, model: "m", inputTokens: 1, outputTokens: 2 });
const req = { messages: [{ role: "user" as const, text: "hi" }] };

function deps(over: Partial<VenueDeps>): VenueDeps {
  return {
    routes: async () => [], server: async () => ok("server"), browser: async () => ok("browser"),
    claim: async () => "c1", record: async () => {}, ...over,
  };
}

describe("asking through the venue's AI links", () => {
  it("says what to do when no link is on", async () => {
    await expect(askVenue(req, deps({}))).rejects.toThrow(/appointed administrator/);
  });

  it("falls back in order and says which link answered", async () => {
    const server = vi.fn().mockRejectedValueOnce(new Error("the provider refused the request (401)")).mockResolvedValue(ok("second"));
    const a = await askVenue(req, deps({ routes: async () => [route("Claude", "SERVER"), route("Backup", "SERVER")], server }));
    expect(a.text).toBe("second");
    expect(a.link).toBe("Backup");
    expect(a.attempts).toEqual([{ link: "Claude", outcome: "FAILED", reason: "the provider refused the request (401)" }, { link: "Backup", outcome: "OK" }]);
  });

  it("claims a local model's call before asking and records the answer", async () => {
    const order: string[] = [];
    const a = await askVenue(req, deps({
      routes: async () => [route("Ollama", "BROWSER")],
      claim: async () => { order.push("claim"); return "c9"; },
      browser: async () => { order.push("ask"); return ok("local"); },
      record: async (c, outcome, ans) => { order.push(`record ${c} ${outcome} ${ans?.outputTokens}`); },
    }));
    expect(a.text).toBe("local");
    expect(order).toEqual(["claim", "ask", "record c9 OK 2"]);
  });

  it("records a local model's failure, then falls back to the server", async () => {
    const record = vi.fn(async () => {});
    const a = await askVenue(req, deps({
      routes: async () => [route("Ollama", "BROWSER"), route("Claude", "SERVER")],
      browser: async () => { throw new AiError("network", "Could not reach it"); },
      record,
    }));
    expect(record).toHaveBeenCalledWith("c1", "NETWORK_ERROR", null);
    expect(a.link).toBe("Claude");
  });

  it("names every link that failed when none answers", async () => {
    await expect(askVenue(req, deps({
      routes: async () => [route("A", "SERVER"), route("B", "SERVER")],
      server: async () => { throw new Error("down"); },
    }))).rejects.toThrow("None of the venue's AI links answered: A (down); B (down).");
  });
});
