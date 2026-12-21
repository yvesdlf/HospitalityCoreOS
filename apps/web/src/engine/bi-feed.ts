// ---------------------------------------------------------------------------
// The reporting-tool feed's request and answer (INS-009), shared by the edge
// function and its tests.
// ---------------------------------------------------------------------------
// Power BI's scheduled refresh accepts Web.Contents only with a fixed base
// address and the variable part in RelativePath and Query, so the dataset is
// the last path segment and the dates are query parameters. The key travels
// in `Authorization: Bearer`, never in the address, where proxy and browser
// logs would keep it.
// ---------------------------------------------------------------------------

export interface FeedRequest {
  key: string;
  dataset: string;
  from: string;
  to: string;
  format: "json" | "csv";
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function readFeedRequest(url: string, authorization: string | null):
  { ok: true; request: FeedRequest } | { ok: false; status: number; error: string } {
  const bearer = /^Bearer\s+(\S+)$/i.exec(authorization ?? "");
  if (!bearer) return { ok: false, status: 401, error: "send the key as Authorization: Bearer <key>" };
  const u = new URL(url);
  if (u.searchParams.has("key") || u.searchParams.has("token")) {
    // Refused rather than ignored, so the key is not left sitting in logs
    // while the tool appears to work.
    return { ok: false, status: 400, error: "the key goes in the Authorization header, not the address" };
  }
  const dataset = u.pathname.split("/").filter(Boolean).pop() ?? "";
  const from = u.searchParams.get("from") ?? "";
  const to = u.searchParams.get("to") ?? "";
  if (!DATE.test(from) || !DATE.test(to)) {
    return { ok: false, status: 400, error: "from and to are required, as YYYY-MM-DD" };
  }
  const format = (u.searchParams.get("format") ?? "json").toLowerCase();
  if (format !== "json" && format !== "csv") return { ok: false, status: 400, error: "format is json or csv" };
  return { ok: true, request: { key: bearer[1], dataset: dataset.replace(/-/g, "_"), from, to, format } };
}

/** The status a refusal from bi_read is answered with. */
export function refusalStatus(error: string): number {
  if (error === "unknown key" || error === "key revoked" || error === "key expired") return 401;
  if (error === "dataset not allowed for this key") return 403;
  return 400;
}

function cell(v: unknown): string {
  if (v === null || v === undefined) return "";
  const s = typeof v === "object" ? JSON.stringify(v) : String(v);
  // A leading = + - @ would be run as a formula by a spreadsheet that opens
  // the file, so it is quoted with a leading apostrophe. A plain negative
  // number is left alone, because it is data and not a formula.
  const guarded = /^[=+\-@]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
  return /[",\r\n]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded;
}

/**
 * Columns in reading order. Postgres hands jsonb keys back sorted by length,
 * which puts "covers" before the date, so the order is set here. An empty
 * answer still gets its header, so a report built on it keeps its columns.
 */
export const DATASET_COLUMNS: Record<string, string[]> = {
  SALES: ["on_date", "business_unit_code", "business_unit_name", "channel_code", "channel_name", "channel_kind",
          "gross_amount", "commission_amount", "net_amount", "covers", "spend_per_cover"],
  COST_OF_GOODS: ["on_date", "business_unit_code", "business_unit_name", "used_cost", "wasted_cost", "total_cost",
                  "movements_with_no_cost"],
};

/** Rows as CSV in the dataset's column order; an unknown dataset takes the first row's. */
export function rowsToCsv(rows: Record<string, unknown>[], dataset?: string): string {
  const cols = DATASET_COLUMNS[(dataset ?? "").toUpperCase()] ?? (rows[0] ? Object.keys(rows[0]) : []);
  if (cols.length === 0) return "";
  return [cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\r\n") + "\r\n";
}
