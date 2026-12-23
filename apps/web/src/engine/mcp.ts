// ---------------------------------------------------------------------------
// The MCP endpoint's protocol and tool catalogue (INT-009), shared by the edge
// function and its tests. No runtime imports, so Deno can use a copy.
// ---------------------------------------------------------------------------
// Spec read 2026-12-23: revision 2026-07-28 (stateless, server/discover,
// Mcp-Method and Mcp-Name headers, protocol version in params._meta) is the
// current one. Most clients in use still speak 2025-11-25 and 2025-06-18,
// which open with `initialize`. Sessions were always optional there, so a
// server that answers initialize and then treats each POST on its own serves
// both eras from one endpoint, as the versioning page allows ("dual-era").
//
// Authorisation is optional in the spec. A venue's key is a bearer token
// that the database checks (agent_identity, 0297). Nothing here decides who
// the caller is. This file only parses, validates and shapes answers.
//
// Every query runs as the key's person, with RLS, so a tool sees what that
// person sees in the app. Tools filter by the key's venue too, because a
// person may belong to more than one.
// ---------------------------------------------------------------------------

export const MODERN_VERSION = "2026-07-28";
export const LEGACY_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];
export const SUPPORTED_VERSIONS = [MODERN_VERSION, ...LEGACY_VERSIONS];
export const SERVER_INFO = { name: "hospitality-core-os", version: "1.0.0" };

export const INSTRUCTIONS =
  "Hospitality Core OS, read as the person whose key this is, at their venue. " +
  "Every figure comes from the venue's own records; say which tool and which dates you used. " +
  "You cannot post stock, takings, approvals or anything else. The propose_ tools leave a " +
  "proposal that the person does in the app, or declines. Allergens are as the venue recorded " +
  "them: an allergen marked as needing review is unconfirmed, and no allergens recorded does not " +
  "mean free from allergens (Regulation 1169/2011).";

export type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

export interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, any>;
}

/** A query to run as the person. $1 is always the key's venue. */
export interface ToolQuery {
  kind: "read";
  sql: string;
  params: unknown[];
  limit: number;
}
export interface ToolProposal {
  kind: "propose";
  proposalKind: "WASTE" | "REQUISITION";
  summary: string;
  payload: Record<string, Json>;
}
export type ToolPlan = ToolQuery | ToolProposal | { kind: "invalid"; message: string };

export interface ToolDef {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, Json>;
  readOnly: boolean;
  plan(args: Record<string, any>): ToolPlan;
}

// ── Argument checks ────────────────────────────────────────────────────────
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function dateRange(args: Record<string, any>, maxDays: number): { from: string; to: string } | string {
  const { from, to } = args;
  if (typeof from !== "string" || !ISO.test(from) || typeof to !== "string" || !ISO.test(to)) {
    return "from and to are dates as YYYY-MM-DD";
  }
  const a = Date.parse(from + "T00:00:00Z"), b = Date.parse(to + "T00:00:00Z");
  if (Number.isNaN(a) || Number.isNaN(b)) return "from and to are real dates";
  if (b < a) return "to is on or after from";
  if ((b - a) / 86_400_000 + 1 > maxDays) return `at most ${maxDays} days in one call; ask in pieces`;
  return { from, to };
}

function search(args: Record<string, any>): string | null {
  const s = args.search;
  if (s === undefined || s === null || s === "") return null;
  if (typeof s !== "string" || s.length > 100) return null;
  // Match literally: % and _ are wildcards in ILIKE.
  return "%" + s.replace(/[\\%_]/g, (c) => "\\" + c) + "%";
}

const dateRangeSchema = (maxDays: number): Record<string, Json> => ({
  type: "object",
  properties: {
    from: { type: "string", description: "First day, YYYY-MM-DD, in the venue's calendar" },
    to: { type: "string", description: `Last day, YYYY-MM-DD. At most ${maxDays} days from the first.` },
  },
  required: ["from", "to"],
  additionalProperties: false,
});
const searchSchema = (what: string): Record<string, Json> => ({
  type: "object",
  properties: { search: { type: "string", description: `Part of the ${what}'s name. Leave out for all.` } },
  additionalProperties: false,
});

interface Line { product_id: string; quantity: number; unit: string; reason?: string }

function lines(args: Record<string, any>, needReason: boolean): Line[] | string {
  const ls = args.lines;
  if (!Array.isArray(ls) || ls.length === 0 || ls.length > 50) return "lines: one to fifty";
  const out: Line[] = [];
  for (const [i, l] of ls.entries()) {
    const n = i + 1;
    if (!l || typeof l !== "object") return `line ${n} is not an object`;
    if (typeof l.product_id !== "string" || !UUID.test(l.product_id)) return `line ${n}: product_id is a product's id from find_products`;
    if (typeof l.quantity !== "number" || !Number.isFinite(l.quantity) || l.quantity <= 0) return `line ${n}: quantity is a number above zero`;
    if (typeof l.unit !== "string" || l.unit.trim() === "" || l.unit.length > 20) return `line ${n}: unit, such as kg or each`;
    if (needReason && (typeof l.reason !== "string" || l.reason.trim() === "")) return `line ${n}: say why it is waste`;
    out.push({ product_id: l.product_id, quantity: l.quantity, unit: l.unit.trim(),
               ...(needReason ? { reason: String(l.reason).trim().slice(0, 200) } : {}) });
  }
  return out;
}

const lineSchema = (withReason: boolean): Record<string, Json> => ({
  type: "array", minItems: 1, maxItems: 50,
  items: {
    type: "object",
    properties: {
      product_id: { type: "string", description: "The product's id, from find_products" },
      quantity: { type: "number", exclusiveMinimum: 0 },
      unit: { type: "string", description: "The unit the quantity is in, such as kg or each" },
      ...(withReason ? { reason: { type: "string", description: "Why it is waste: spoiled, dropped, past use-by…" } } : {}),
    },
    required: withReason ? ["product_id", "quantity", "unit", "reason"] : ["product_id", "quantity", "unit"],
    additionalProperties: false,
  },
});

// ── The tools ──────────────────────────────────────────────────────────────
// Deterministic order, the same for every caller (spec: the list must not
// vary per connection). A tool the person has no access to still appears,
// and answers with nothing, as the app's screens do.
export const TOOLS: ToolDef[] = [
  {
    name: "venue_today",
    title: "Today at the venue",
    description: "Today's headline figures: takings, profit, unanswered requests, emergency jobs, unread handovers. Money and pay show only if the person may see them.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    readOnly: true,
    plan: () => ({ kind: "read", sql: "select * from public.venue_overview where org_id = $1", params: [], limit: 1 }),
  },
  {
    name: "sales_by_day",
    title: "Takings by day",
    description: "Takings by day, outlet and channel: gross, commission, net, covers.",
    inputSchema: dateRangeSchema(92),
    readOnly: true,
    plan: (a) => {
      const r = dateRange(a, 92);
      if (typeof r === "string") return { kind: "invalid", message: r };
      return { kind: "read", limit: 2000, params: [r.from, r.to],
        sql: `select on_date, business_unit_code, business_unit_name, channel_name, gross_amount::text, commission_amount::text,
                     net_amount::text, covers from public.revenue_daily
               where org_id = $1 and on_date between $2::date and $3::date order by on_date, business_unit_code, channel_name` };
    },
  },
  {
    name: "profit_by_outlet",
    title: "Profit by outlet and day",
    description: "Revenue, labour, goods and waste cost and gross profit by outlet and day. Needs the person's pay access; without it, nothing is returned.",
    inputSchema: dateRangeSchema(92),
    readOnly: true,
    plan: (a) => {
      const r = dateRange(a, 92);
      if (typeof r === "string") return { kind: "invalid", message: r };
      return { kind: "read", limit: 2000, params: [r.from, r.to],
        sql: `select on_date, unit_code, unit_name, revenue_net::text, labour_cost::text, goods_cost::text, waste_cost::text,
                     gross_profit::text, gross_profit_percent::text, unattributed_goods_cost::text from public.unit_profit_daily
               where org_id = $1 and on_date between $2::date and $3::date order by on_date, unit_code` };
    },
  },
  {
    name: "find_products",
    title: "Find products",
    description: "Products by name, with their id (for the propose_ tools), stock unit, par level and reorder point.",
    inputSchema: searchSchema("product"),
    readOnly: true,
    plan: (a) => ({ kind: "read", limit: 50, params: [search(a)],
      sql: `select id, name, category, supplier, stock_unit, par_level::text, reorder_point::text from public.products
             where org_id = $1 and ($2::text is null or name ilike $2) order by name` }),
  },
  {
    name: "stock_on_hand",
    title: "Stock on hand",
    description: "What the books say is on hand per product, against par and reorder point. A count is the truth; this is the ledger.",
    inputSchema: searchSchema("product"),
    readOnly: true,
    plan: (a) => ({ kind: "read", limit: 300, params: [search(a)],
      sql: `select p.id, p.name, p.stock_unit, s.on_hand::text, p.par_level::text, p.reorder_point::text, s.last_movement_at
              from public.products p join public.product_stock s on s.product_id = p.id
             where p.org_id = $1 and ($2::text is null or p.name ilike $2) order by p.name` }),
  },
  {
    name: "recipes",
    title: "Recipes",
    description: "Recipes by name: status, category, menu price and recorded allergens. Allergens are as recorded, not a free-from claim.",
    inputSchema: searchSchema("recipe"),
    readOnly: true,
    plan: (a) => ({ kind: "read", limit: 100, params: [search(a)],
      sql: `select id, name, category, status, menu_price::text, currency, allergens, declared_allergens from public.recipes
             where org_id = $1 and ($2::text is null or name ilike $2) order by name` }),
  },
  {
    name: "rooms_board",
    title: "Rooms board",
    description: "Housekeeping: each room's cleaning state, occupancy, today's task and attendant, and open maintenance jobs.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    readOnly: true,
    plan: () => ({ kind: "read", limit: 1000, params: [],
      sql: `select room_number, floor, state, occupancy, room_type_name, task_kind, task_status, attendant, jobs_open, jobs_blocking
              from public.housekeeping_board where org_id = $1 order by floor, room_number` }),
  },
  {
    name: "maintenance_due",
    title: "Maintenance due",
    description: "Planned maintenance that is due or overdue, statutory first.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    readOnly: true,
    plan: () => ({ kind: "read", limit: 500, params: [],
      sql: `select code, title, asset_name, location_name, statutory, criticality, due_on, days_overdue, job_open
              from public.maintenance_due where org_id = $1 order by statutory desc, days_overdue desc nulls last` }),
  },
  {
    name: "my_proposals",
    title: "My proposals",
    description: "Proposals this person's agents have left, and whether the person did them or declined.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    readOnly: true,
    plan: () => ({ kind: "read", limit: 100, params: [],
      sql: `select id, kind, summary, status, proposed_at, settled_at, settled_note from public.agent_proposals
             where org_id = $1 order by proposed_at desc` }),
  },
  {
    name: "propose_waste",
    title: "Propose a waste entry",
    description: "Leaves a proposal to record waste. Nothing is posted: the person sees it in the app and records it there, or declines.",
    inputSchema: {
      type: "object",
      properties: { lines: lineSchema(true), note: { type: "string", description: "Anything the person should know" } },
      required: ["lines"], additionalProperties: false,
    },
    readOnly: false,
    plan: (a) => {
      const ls = lines(a, true);
      if (typeof ls === "string") return { kind: "invalid", message: ls };
      const note = typeof a.note === "string" ? a.note.trim().slice(0, 500) : "";
      return { kind: "propose", proposalKind: "WASTE",
        summary: `Record waste: ${ls.length} line${ls.length === 1 ? "" : "s"}${note ? ` (${note.slice(0, 120)})` : ""}`,
        payload: { lines: ls as unknown as Json[], note } };
    },
  },
  {
    name: "propose_requisition",
    title: "Propose a requisition",
    description: "Leaves a proposal to raise a purchase requisition. Nothing is ordered: the person raises it in the app, where it is approved like any other, or declines.",
    inputSchema: {
      type: "object",
      properties: {
        lines: lineSchema(false),
        needed_by: { type: "string", description: "YYYY-MM-DD, if there is a date it is needed by" },
        justification: { type: "string", description: "Why it is needed" },
      },
      required: ["lines", "justification"], additionalProperties: false,
    },
    readOnly: false,
    plan: (a) => {
      const ls = lines(a, false);
      if (typeof ls === "string") return { kind: "invalid", message: ls };
      if (a.needed_by !== undefined && (typeof a.needed_by !== "string" || !ISO.test(a.needed_by))) {
        return { kind: "invalid", message: "needed_by is a date as YYYY-MM-DD" };
      }
      if (typeof a.justification !== "string" || a.justification.trim() === "") {
        return { kind: "invalid", message: "say why it is needed" };
      }
      const why = a.justification.trim().slice(0, 500);
      return { kind: "propose", proposalKind: "REQUISITION",
        summary: `Raise a requisition: ${ls.length} line${ls.length === 1 ? "" : "s"}. ${why.slice(0, 160)}`,
        payload: { lines: ls as unknown as Json[], needed_by: a.needed_by ?? null, justification: why } };
    },
  },
];

export function toolList(): Json[] {
  return TOOLS.map((t) => ({
    name: t.name,
    title: t.title,
    description: t.description,
    inputSchema: t.inputSchema,
    annotations: { title: t.title, readOnlyHint: t.readOnly, destructiveHint: false,
                   idempotentHint: t.readOnly, openWorldHint: false },
  }));
}

// ── The protocol ───────────────────────────────────────────────────────────
export interface Incoming {
  method: string;           // HTTP method
  headers: Record<string, string | null>; // lower-cased names
  body: unknown;
}

/** What the endpoint should do with a request, before any database call. */
export type Step =
  | { kind: "reply"; status: number; body?: Json; headers?: Record<string, string> }
  | { kind: "tool"; id: string | number; tool: ToolDef; args: Record<string, any>; modern: boolean };

const rpcError = (id: JsonRpcRequest["id"], code: number, message: string, data?: Json): Json =>
  ({ jsonrpc: "2.0", id: id ?? null, error: { code, message, ...(data !== undefined ? { data } : {}) } });
const rpcResult = (id: JsonRpcRequest["id"], result: Json): Json => ({ jsonrpc: "2.0", id: id ?? null, result });

export function bearer(header: string | null): string | null {
  const m = /^Bearer\s+(\S+)$/i.exec(header ?? "");
  return m ? m[1] : null;
}

/**
 * Everything up to the tool call. The endpoint checks the key before calling
 * this, for initialize and server/discover too: a server that answers those to
 * anyone tells a scanner what it is.
 */
export function route(req: Incoming): Step {
  if (req.method === "GET" || req.method === "DELETE") {
    return { kind: "reply", status: 405, headers: { allow: "POST" } };
  }
  if (req.method !== "POST") return { kind: "reply", status: 405, headers: { allow: "POST" } };
  const msg = req.body as JsonRpcRequest;
  if (!msg || typeof msg !== "object" || Array.isArray(msg) || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return { kind: "reply", status: 400, body: rpcError(null, -32600, "a single JSON-RPC 2.0 request") };
  }
  const isNotification = msg.id === undefined;
  const meta = (msg.params?._meta ?? {}) as Record<string, unknown>;
  const metaVersion = meta["io.modelcontextprotocol/protocolVersion"];
  const headerVersion = req.headers["mcp-protocol-version"];
  const modern = typeof metaVersion === "string";

  if (modern) {
    if (metaVersion !== MODERN_VERSION) {
      return { kind: "reply", status: 400, body: rpcError(msg.id, -32022, "unsupported protocol version",
        { supported: SUPPORTED_VERSIONS, requested: metaVersion as string }) };
    }
    if (headerVersion !== metaVersion) {
      return { kind: "reply", status: 400, body: rpcError(msg.id, -32020, "MCP-Protocol-Version does not match the request's protocol version") };
    }
    if (req.headers["mcp-method"] !== msg.method) {
      return { kind: "reply", status: 400, body: rpcError(msg.id, -32020, "Mcp-Method does not match the request's method") };
    }
    if (msg.method === "tools/call" && req.headers["mcp-name"] !== msg.params?.name) {
      return { kind: "reply", status: 400, body: rpcError(msg.id, -32020, "Mcp-Name does not match the tool's name") };
    }
  } else if (headerVersion && !SUPPORTED_VERSIONS.includes(headerVersion)) {
    return { kind: "reply", status: 400, body: rpcError(msg.id, -32022, "unsupported protocol version",
      { supported: SUPPORTED_VERSIONS, requested: headerVersion }) };
  }

  if (isNotification) return { kind: "reply", status: 202 };

  switch (msg.method) {
    case "initialize": {
      const asked = String(msg.params?.protocolVersion ?? "");
      return { kind: "reply", status: 200, body: rpcResult(msg.id, {
        protocolVersion: LEGACY_VERSIONS.includes(asked) ? asked : LEGACY_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: INSTRUCTIONS,
      }) };
    }
    case "server/discover":
      return { kind: "reply", status: 200, body: rpcResult(msg.id, {
        resultType: "complete",
        supportedVersions: [MODERN_VERSION],
        capabilities: { tools: {} },
        ttlMs: 3_600_000,
        cacheScope: "public",
        instructions: INSTRUCTIONS,
        _meta: { "io.modelcontextprotocol/serverInfo": SERVER_INFO },
      }) };
    case "ping":
      return { kind: "reply", status: 200, body: rpcResult(msg.id, modern ? { resultType: "complete" } : {}) };
    case "tools/list":
      return { kind: "reply", status: 200, body: rpcResult(msg.id, modern
        ? { resultType: "complete", tools: toolList(), ttlMs: 3_600_000, cacheScope: "public" }
        : { tools: toolList() }) };
    case "tools/call": {
      const name = msg.params?.name;
      const tool = TOOLS.find((t) => t.name === name);
      if (!tool) return { kind: "reply", status: 200, body: rpcError(msg.id, -32602, `Unknown tool: ${String(name)}`) };
      const args = msg.params?.arguments ?? {};
      if (typeof args !== "object" || Array.isArray(args)) {
        return { kind: "reply", status: 200, body: rpcError(msg.id, -32602, "arguments is an object") };
      }
      return { kind: "tool", id: msg.id as string | number, tool, args, modern };
    }
    default:
      return { kind: "reply", status: modern ? 404 : 200, body: rpcError(msg.id, -32601, `Method not found: ${msg.method}`) };
  }
}

/** A tool's answer: rows as JSON text, and as structured content. */
export function toolResult(id: string | number, modern: boolean, data: Json, isError = false): Json {
  const text = typeof data === "string" ? data : JSON.stringify(data);
  return rpcResult(id, {
    ...(modern ? { resultType: "complete" } : {}),
    content: [{ type: "text", text }],
    ...(typeof data === "object" && data !== null && !isError ? { structuredContent: data } : {}),
    isError,
  });
}

/** The 401 for a missing, unknown, revoked or expired key. */
export function unauthorised(reason: string): Step {
  return { kind: "reply", status: 401, headers: { "www-authenticate": `Bearer realm="hospitality-core-os", error="invalid_token"` },
    body: rpcError(null, -32001, reason) };
}
