// ---------------------------------------------------------------------------
// INS-008: any report, as a chart
// ---------------------------------------------------------------------------
// The builder charts the sheet a report already produces (report-export's
// ReportSheet). It does not query tables itself, so every chart keeps that
// report's gate, its cost isolation and its caveats. A chart builder over
// raw tables would be a second way to read data, with none of those.
//
// A blank is not a zero (AGENTS §10). A row whose value is blank is left
// out of the chart and counted, and the count is printed under the chart,
// so a dip to nothing is never a gap drawn as a fact.
// ---------------------------------------------------------------------------

import type { Cell } from "@/lib/csv";

export type ChartKind = "bar" | "stacked" | "line" | "pie";

export interface ChartColumn { label: string; numeric?: boolean }

export interface ChartInput { columns: ChartColumn[]; rows: Cell[][] }

export interface ChartSeries { name: string; values: (number | null)[] }

export interface ChartData {
  labels: string[];
  series: ChartSeries[];
  /** Rows left out because a chosen value was blank, by series name. */
  blanks: Record<string, number>;
  /** Why this chart cannot be drawn as asked, in words; null when it can. */
  refusal: string | null;
}

export function chartableColumns(input: ChartInput): { labels: number[]; values: number[] } {
  const labels: number[] = [];
  const values: number[] = [];
  input.columns.forEach((c, i) => (c.numeric ? values : labels).push(i));
  return { labels, values };
}

/** A number from a cell, or null for a blank or something that is not one. */
export function cellNumber(c: Cell): number | null {
  if (c === null || c === undefined) return null;
  if (typeof c === "number") return Number.isFinite(c) ? c : null;
  const t = c.replace(/[,\s%]/g, "").replace(/^[^\d.-]+/, "");
  if (t === "" || t === "-" ) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export function buildChart(input: ChartInput, kind: ChartKind, labelCol: number, valueCols: number[]): ChartData {
  const labels = input.rows.map((r) => String(r[labelCol] ?? "").trim() || "(no name)");
  const series = valueCols.map((v) => ({
    name: input.columns[v]?.label ?? `Column ${v + 1}`,
    values: input.rows.map((r) => cellNumber(r[v])),
  }));
  const blanks: Record<string, number> = {};
  for (const s of series) {
    const n = s.values.filter((x) => x === null).length;
    if (n > 0) blanks[s.name] = n;
  }
  let refusal: string | null = null;
  if (input.rows.length === 0) refusal = "There are no rows to chart.";
  else if (valueCols.length === 0) refusal = "Choose at least one figure to chart.";
  else if (kind === "pie") {
    if (valueCols.length !== 1) refusal = "A pie shows one figure. Choose only one.";
    else if (series[0].values.some((x) => x !== null && x < 0))
      refusal = "A pie cannot show a negative figure. Use a bar chart.";
    else if (series[0].values.every((x) => !x)) refusal = "Every figure is zero or blank, so there is no pie to draw.";
  } else if (kind === "stacked" && series.some((s) => s.values.some((x) => x !== null && x < 0)))
    refusal = "Stacked bars cannot mix negative figures. Use side-by-side bars.";
  return { labels, series, blanks, refusal };
}

/** Round, readable axis ticks covering [min, max], always including zero. */
export function niceTicks(min: number, max: number, count = 5): number[] {
  const lo = Math.min(0, min);
  const hi = Math.max(0, max);
  if (lo === hi) return [0, 1];
  const raw = (hi - lo) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const start = Math.floor(lo / step) * step;
  const ticks: number[] = [];
  for (let t = start; t <= hi + step * 1e-9; t += step) ticks.push(Number(t.toPrecision(12)));
  if (ticks[ticks.length - 1] < hi) ticks.push(Number((ticks[ticks.length - 1] + step).toPrecision(12)));
  return ticks;
}
