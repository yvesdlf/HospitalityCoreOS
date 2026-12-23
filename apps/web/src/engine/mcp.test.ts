import { describe, it, expect } from "vitest";
import { MODERN_VERSION, TOOLS, bearer, route, toolResult } from "./mcp";

const meta = { "io.modelcontextprotocol/protocolVersion": MODERN_VERSION, "io.modelcontextprotocol/clientCapabilities": {} };
const modern = (method: string, params: Record<string, unknown> = {}, extra: Record<string, string> = {}) => route({
  method: "POST",
  headers: { "mcp-protocol-version": MODERN_VERSION, "mcp-method": method, ...extra },
  body: { jsonrpc: "2.0", id: 1, method, params: { ...params, _meta: meta } },
});
const legacy = (method: string, params: Record<string, unknown> = {}, id: number | null = 1) => route({
  method: "POST", headers: {}, body: { jsonrpc: "2.0", ...(id === null ? {} : { id }), method, params },
});
const tool = (name: string) => TOOLS.find((t) => t.name === name)!;

describe("the MCP endpoint's protocol", () => {
  it("answers a 2025 client's initialize, then treats each request on its own", () => {
    const s = legacy("initialize", { protocolVersion: "2025-06-18" });
    expect(s.kind === "reply" && (s.body as any).result.protocolVersion).toBe("2025-06-18");
    expect(legacy("notifications/initialized", {}, null)).toMatchObject({ kind: "reply", status: 202 });
    const list = legacy("tools/list");
    expect(list.kind === "reply" && (list.body as any).result.tools.map((t: any) => t.name)).toContain("venue_today");
  });

  it("answers server/discover for the 2026-07-28 revision", () => {
    const s = modern("server/discover");
    expect(s.kind === "reply" && (s.body as any).result).toMatchObject({ resultType: "complete", supportedVersions: [MODERN_VERSION] });
  });

  it("refuses headers that disagree with the body (-32020)", () => {
    const s = modern("tools/call", { name: "venue_today" }, { "mcp-name": "rooms_board" });
    expect(s).toMatchObject({ kind: "reply", status: 400 });
    expect(s.kind === "reply" && (s.body as any).error.code).toBe(-32020);
    const v = route({ method: "POST", headers: { "mcp-protocol-version": "2025-06-18", "mcp-method": "tools/list" },
      body: { jsonrpc: "2.0", id: 1, method: "tools/list", params: { _meta: meta } } });
    expect(v.kind === "reply" && (v.body as any).error.code).toBe(-32020);
  });

  it("names the versions it speaks when asked for one it does not (-32022)", () => {
    const s = route({ method: "POST", headers: { "mcp-protocol-version": "2030-01-01", "mcp-method": "tools/list" },
      body: { jsonrpc: "2.0", id: 1, method: "tools/list", params: { _meta: { ...meta, "io.modelcontextprotocol/protocolVersion": "2030-01-01" } } } });
    expect(s.kind === "reply" && (s.body as any).error).toMatchObject({ code: -32022, data: { requested: "2030-01-01" } });
  });

  it("has no stream to open, and says so", () => {
    expect(route({ method: "GET", headers: {}, body: null })).toMatchObject({ kind: "reply", status: 405 });
  });

  it("refuses an unknown tool as a protocol error, not a tool result", () => {
    const s = legacy("tools/call", { name: "post_stock" });
    expect(s.kind === "reply" && (s.body as any).error.code).toBe(-32602);
  });

  it("marks only the propose_ tools as anything but read-only, and none as destructive", () => {
    const s = legacy("tools/list");
    const tools = s.kind === "reply" ? (s.body as any).result.tools : [];
    for (const t of tools) {
      expect(t.annotations.readOnlyHint).toBe(!t.name.startsWith("propose_"));
      expect(t.annotations.destructiveHint).toBe(false);
    }
  });

  it("reads the bearer key and nothing else", () => {
    expect(bearer("Bearer hcos_agent_abc")).toBe("hcos_agent_abc");
    expect(bearer("Basic abc")).toBeNull();
    expect(bearer(null)).toBeNull();
  });

  it("puts the rows in text as well as structured content", () => {
    const r = toolResult(1, true, { rows: [] }) as any;
    expect(r.result).toMatchObject({ resultType: "complete", isError: false, structuredContent: { rows: [] } });
    expect(JSON.parse(r.result.content[0].text)).toEqual({ rows: [] });
  });
});

describe("the tools", () => {
  it("filter every read by the key's venue, as $1", () => {
    for (const t of TOOLS) {
      const p = t.plan({ from: "2026-12-01", to: "2026-12-02", search: "x" });
      if (p.kind === "read") expect(p.sql).toMatch(/org_id = \$1/);
    }
  });

  it("cap a date range, so a figure is asked for in pieces", () => {
    expect(tool("sales_by_day").plan({ from: "2026-01-01", to: "2026-04-03" })).toEqual({ kind: "invalid", message: "at most 92 days in one call; ask in pieces" });
    expect(tool("sales_by_day").plan({ from: "2026-02-01", to: "2026-01-01" })).toMatchObject({ kind: "invalid" });
    expect(tool("sales_by_day").plan({ from: "1 Jan", to: "2026-01-02" })).toMatchObject({ kind: "invalid" });
    expect(tool("sales_by_day").plan({ from: "2026-01-01", to: "2026-04-02" })).toMatchObject({ kind: "read", params: ["2026-01-01", "2026-04-02"] });
  });

  it("search for a name literally: % and _ are not wildcards", () => {
    expect(tool("find_products").plan({ search: "50%_off" })).toMatchObject({ params: ["%50\\%\\_off%"] });
    expect(tool("find_products").plan({})).toMatchObject({ params: [null] });
  });

  it("send money as text, so no figure passes through a float", () => {
    const p = tool("profit_by_outlet").plan({ from: "2026-12-01", to: "2026-12-01" });
    expect(p.kind === "read" && p.sql).toMatch(/gross_profit::text/);
  });

  it("propose waste only with a reason on every line", () => {
    const id = "0b0b0b0b-0000-4000-8000-000000000001";
    expect(tool("propose_waste").plan({ lines: [{ product_id: id, quantity: 2, unit: "kg" }] }))
      .toEqual({ kind: "invalid", message: "line 1: say why it is waste" });
    expect(tool("propose_waste").plan({ lines: [{ product_id: "flour", quantity: 2, unit: "kg", reason: "x" }] }))
      .toMatchObject({ kind: "invalid" });
    expect(tool("propose_waste").plan({ lines: [{ product_id: id, quantity: -1, unit: "kg", reason: "x" }] }))
      .toMatchObject({ kind: "invalid" });
    expect(tool("propose_waste").plan({ lines: [{ product_id: id, quantity: 2, unit: "kg", reason: "weevils" }] }))
      .toMatchObject({ kind: "propose", proposalKind: "WASTE", summary: "Record waste: 1 line" });
  });

  it("propose a requisition only with a reason for it", () => {
    const id = "0b0b0b0b-0000-4000-8000-000000000001";
    expect(tool("propose_requisition").plan({ lines: [{ product_id: id, quantity: 10, unit: "kg" }] }))
      .toEqual({ kind: "invalid", message: "say why it is needed" });
    expect(tool("propose_requisition").plan({ lines: [{ product_id: id, quantity: 10, unit: "kg" }], justification: "Weekend", needed_by: "Friday" }))
      .toMatchObject({ kind: "invalid" });
  });
});
