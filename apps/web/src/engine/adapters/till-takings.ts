// ---------------------------------------------------------------------------
// The till's takings, as an adapter (INT-001)
// ---------------------------------------------------------------------------
// The first adapter is the file import that already exists, put behind the
// adapter interface so the runner is proved on something real before a live
// till (INT-003) depends on it.
//
// One item is one business day. The key is the day and a hash of its rows:
// the same day sent again is skipped, and a corrected day has a different key
// and goes through, where import_takings replaces the earlier file day (and
// still refuses to overwrite a day somebody typed by hand).
// ---------------------------------------------------------------------------

import type { Adapter } from "../integration-runner";

export interface TakingsRow {
  date: string;
  outlet: string;
  channel: string;
  gross: string;
  covers?: string;
  commission?: string;
}

export interface TakingsDay {
  date: string;
  rows: TakingsRow[];
}

/** FNV-1a, 32-bit. Not security: a stable fingerprint of a day's rows. */
export function fingerprint(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/** Rows in a fixed order and shape, so the same day always hashes the same. */
function canonical(rows: TakingsRow[]): string {
  return JSON.stringify(
    rows
      .map((r) => [r.date.trim(), r.outlet.trim(), r.channel.trim(), r.gross.trim(), (r.covers ?? "").trim(), (r.commission ?? "").trim()])
      .sort((a, b) => a.join("|").localeCompare(b.join("|"))),
  );
}

export function groupByDay(rows: TakingsRow[]): TakingsDay[] {
  const days = new Map<string, TakingsRow[]>();
  for (const r of rows) {
    const d = r.date.trim();
    days.set(d, [...(days.get(d) ?? []), r]);
  }
  return [...days.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, rs]) => ({ date, rows: rs }));
}

export function tillTakingsAdapter(opts: {
  pullRows: () => Promise<TakingsRow[]>;
  importDay: (day: TakingsDay) => Promise<void>;
}): Adapter<TakingsDay> {
  return {
    provider: "TILL_FILE",
    pull: async () => groupByDay(await opts.pullRows()),
    keyOf: (day) => `takings:${day.date}:${fingerprint(canonical(day.rows))}`,
    apply: (day) => opts.importDay(day),
    revive: (payload) => {
      const p = payload as Partial<TakingsDay>;
      if (typeof p?.date !== "string" || !Array.isArray(p.rows)) throw new Error("not a day of takings");
      return { date: p.date, rows: p.rows as TakingsRow[] };
    },
  };
}
