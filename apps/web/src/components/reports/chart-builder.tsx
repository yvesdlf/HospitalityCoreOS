// ---------------------------------------------------------------------------
// INS-008: chart the report on screen, and download it as a picture
// ---------------------------------------------------------------------------
// Hand-drawn SVG rather than a chart library. The export comment in
// report-export.ts says why: the people using this are on a kitchen tablet
// over hotel wifi, and a charting library was turned down at 180 kB.
//
// The picture carries the report's title, venue, period and caveats under
// the chart, and how many rows were left out as blank. A PNG is the format
// most likely to be pasted into a slide with no context around it.
// ---------------------------------------------------------------------------

import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ImageDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ReportSheet } from "@/lib/report-export";
import { reportFilename } from "@/lib/report-export";
import { buildChart, chartableColumns, niceTicks, type ChartData, type ChartKind } from "@/engine/report-chart";

// Okabe–Ito: distinguishable with the common colour-vision deficiencies.
const PALETTE = ["#0072B2", "#E69F00", "#009E73", "#CC79A7", "#56B4E9", "#D55E00", "#F0E442", "#000000"];
const KINDS: { kind: ChartKind; label: string }[] = [
  { kind: "bar", label: "Bars" }, { kind: "stacked", label: "Stacked bars" }, { kind: "line", label: "Line" }, { kind: "pie", label: "Pie" },
];
const W = 760, H = 340, PAD = { l: 64, r: 16, t: 16, b: 72 };
const fmt = (n: number) => Math.abs(n) >= 1000 ? n.toLocaleString(undefined, { maximumFractionDigits: 0 }) : n.toLocaleString(undefined, { maximumFractionDigits: 2 });
const short = (s: string, n = 14) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

interface Saved { kind: ChartKind; label: number; values: number[] }
const storeKey = (title: string) => `hcos.report-chart.${title}`;
function loadSaved(title: string): Saved | null {
  try { return JSON.parse(localStorage.getItem(storeKey(title)) ?? "null"); } catch { return null; }
}

export function ChartBuilder({ build }: { build: () => ReportSheet }) {
  const sheet = useMemo(() => build(), [build]);
  const cols = useMemo(() => chartableColumns(sheet), [sheet]);
  const saved = loadSaved(sheet.title);
  const valid = (s: Saved | null) => !!s && cols.labels.includes(s.label) && s.values.every((v) => cols.values.includes(v));
  const [kind, setKind] = useState<ChartKind>(valid(saved) ? saved!.kind : "bar");
  const [label, setLabel] = useState<number>(valid(saved) ? saved!.label : cols.labels[0] ?? 0);
  const [values, setValues] = useState<number[]>(valid(saved) ? saved!.values : cols.values.slice(0, 1));
  const svgRef = useRef<SVGSVGElement>(null);

  const remember = (s: Saved) => { try { localStorage.setItem(storeKey(sheet.title), JSON.stringify(s)); } catch { /* private mode */ } };
  const pickKind = (k: ChartKind) => { setKind(k); remember({ kind: k, label, values }); };
  const pickLabel = (l: number) => { setLabel(l); remember({ kind, label: l, values }); };
  const toggle = (v: number) => {
    const next = values.includes(v) ? values.filter((x) => x !== v) : [...values, v].sort((a, b) => a - b);
    setValues(next); remember({ kind, label, values: next });
  };

  if (cols.values.length === 0)
    return <p className="text-sm text-muted-foreground">This report has no figures to chart.</p>;
  const data = buildChart(sheet, kind, label, values);
  const blankNote = Object.entries(data.blanks).map(([n, c]) => `${n}: ${c} blank row${c === 1 ? "" : "s"} left out`).join("; ");
  const captions = [`${sheet.title} · ${sheet.venue} · ${sheet.period} · produced ${sheet.printedOn}`, ...(blankNote ? [blankNote] : []), ...sheet.caveats];

  return (
    <div className="space-y-3 rounded-lg border p-3" data-testid="chart-builder">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <div role="radiogroup" aria-label="Chart type" className="flex gap-1">
          {KINDS.map((k) => (
            <Button key={k.kind} size="sm" variant={kind === k.kind ? "default" : "outline"} role="radio" aria-checked={kind === k.kind} onClick={() => pickKind(k.kind)}>{k.label}</Button>
          ))}
        </div>
        {cols.labels.length > 1 && (
          <label className="flex items-center gap-1">Along the bottom
            <select className="h-8 rounded-md border bg-transparent px-1" value={label} onChange={(e) => pickLabel(Number(e.target.value))}>
              {cols.labels.map((i) => <option key={i} value={i}>{sheet.columns[i].label}</option>)}
            </select>
          </label>
        )}
        <fieldset className="flex flex-wrap items-center gap-2">
          <legend className="sr-only">Figures</legend>
          {cols.values.map((i) => (
            <label key={i} className="flex items-center gap-1">
              <input type="checkbox" checked={values.includes(i)} onChange={() => toggle(i)} />{sheet.columns[i].label}
            </label>
          ))}
        </fieldset>
        <Button size="sm" variant="outline" className="ml-auto" disabled={!!data.refusal}
          onClick={() => svgRef.current && downloadPng(svgRef.current, reportFilename(sheet, "png")).catch((e) => toast.error("The picture could not be made", { description: String(e) }))}>
          <ImageDown aria-hidden="true" />PNG
        </Button>
      </div>
      {data.refusal
        ? <p role="status" className="text-sm text-muted-foreground">{data.refusal}</p>
        : <ChartSvg svgRef={svgRef} data={data} kind={kind} captions={captions} />}
    </div>
  );
}

function ChartSvg({ data, kind, captions, svgRef }: { data: ChartData; kind: ChartKind; captions: string[]; svgRef: React.Ref<SVGSVGElement> }) {
  const capH = 16 * captions.length + 8;
  const legend = data.series.length > 1 || kind === "pie";
  return (
    <svg ref={svgRef} viewBox={`0 0 ${W} ${H + capH}`} width="100%" role="img" aria-label={captions[0]}
         xmlns="http://www.w3.org/2000/svg" fontFamily="system-ui, sans-serif" fontSize="11" style={{ color: "inherit" }}>
      {kind === "pie" ? <Pie data={data} /> : <Axes data={data} kind={kind} />}
      {legend && kind !== "pie" && data.series.map((s, i) => (
        <g key={s.name} transform={`translate(${PAD.l + i * 150}, ${H - 14})`}>
          <rect width="10" height="10" fill={PALETTE[i % PALETTE.length]} /><text x="14" y="9" fill="currentColor">{short(s.name, 20)}</text>
        </g>
      ))}
      {captions.map((c, i) => (
        <text key={i} x={8} y={H + 14 + i * 16} fill="currentColor" opacity={i === 0 ? 1 : 0.75}>{c.length > 130 ? c.slice(0, 129) + "…" : c}</text>
      ))}
    </svg>
  );
}

function Axes({ data, kind }: { data: ChartData; kind: ChartKind }) {
  const n = data.labels.length;
  const totals = data.labels.map((_, i) => data.series.reduce((a, s) => a + (s.values[i] ?? 0), 0));
  const all = kind === "stacked" ? totals : data.series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  const ticks = niceTicks(Math.min(...all, 0), Math.max(...all, 0));
  const lo = ticks[0], hi = ticks[ticks.length - 1];
  const ph = H - PAD.t - PAD.b, pw = W - PAD.l - PAD.r;
  const y = (v: number) => PAD.t + ph - ((v - lo) / (hi - lo)) * ph;
  const band = pw / Math.max(n, 1);
  const x = (i: number) => PAD.l + band * i + band / 2;
  const every = Math.ceil(n / 16);
  return (
    <g>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke="currentColor" opacity={t === 0 ? 0.6 : 0.12} />
          <text x={PAD.l - 6} y={y(t) + 4} textAnchor="end" fill="currentColor">{fmt(t)}</text>
        </g>
      ))}
      {data.labels.map((l, i) => i % every === 0 && (
        <text key={i} transform={`translate(${x(i)}, ${H - PAD.b + 14}) rotate(${n > 8 ? -35 : 0})`} textAnchor={n > 8 ? "end" : "middle"} fill="currentColor">
          <title>{l}</title>{short(l)}
        </text>
      ))}
      {kind === "line" ? data.series.map((s, si) => {
        // A blank breaks the line rather than being drawn through as a zero.
        const segs: string[] = []; let cur = "";
        s.values.forEach((v, i) => { if (v === null) { if (cur) segs.push(cur); cur = ""; } else cur += `${cur ? "L" : "M"}${x(i)},${y(v)}`; });
        if (cur) segs.push(cur);
        const c = PALETTE[si % PALETTE.length];
        return (
          <g key={s.name}>
            {segs.map((d, k) => <path key={k} d={d} fill="none" stroke={c} strokeWidth="2" />)}
            {s.values.map((v, i) => v !== null && <circle key={i} cx={x(i)} cy={y(v)} r="3" fill={c}><title>{`${data.labels[i]}: ${fmt(v)}`}</title></circle>)}
          </g>
        );
      }) : data.labels.map((_, i) => {
        const inner = band * 0.8;
        if (kind === "stacked") {
          let acc = 0;
          return <g key={i}>{data.series.map((s, si) => {
            const v = s.values[i] ?? 0; const top = y(acc + v), bottom = y(acc); acc += v;
            return <rect key={si} x={x(i) - inner / 2} y={top} width={inner} height={Math.max(0, bottom - top)} fill={PALETTE[si % PALETTE.length]}><title>{`${data.labels[i]}, ${s.name}: ${fmt(v)}`}</title></rect>;
          })}</g>;
        }
        const w = inner / data.series.length;
        return <g key={i}>{data.series.map((s, si) => {
          const v = s.values[i]; if (v === null) return null;
          return <rect key={si} x={x(i) - inner / 2 + si * w} y={Math.min(y(v), y(0))} width={Math.max(1, w - 1)} height={Math.abs(y(v) - y(0))} fill={PALETTE[si % PALETTE.length]}><title>{`${data.labels[i]}, ${s.name}: ${fmt(v)}`}</title></rect>;
        })}</g>;
      })}
    </g>
  );
}

function Pie({ data }: { data: ChartData }) {
  const vals = data.series[0].values.map((v) => v ?? 0);
  const total = vals.reduce((a, b) => a + b, 0);
  const cx = 180, cy = (H - 20) / 2, r = 130;
  // Each slice starts where the ones before it end.
  const starts = vals.map((_, i) => -Math.PI / 2 + (vals.slice(0, i).reduce((a, b) => a + b, 0) / total) * Math.PI * 2);
  const slices = vals.map((v, i) => {
    const a0 = starts[i];
    const a1 = a0 + (v / total) * Math.PI * 2;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const d = v === total ? `M${cx - r},${cy}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0`
      : `M${cx},${cy}L${cx + r * Math.cos(a0)},${cy + r * Math.sin(a0)}A${r},${r} 0 ${large},1 ${cx + r * Math.cos(a1)},${cy + r * Math.sin(a1)}Z`;
    return { d, i, v };
  }).filter((s) => s.v > 0);
  const shown = slices.slice(0, 14);
  return (
    <g>
      {slices.map((s) => <path key={s.i} d={s.d} fill={PALETTE[s.i % PALETTE.length]} stroke="#fff" strokeWidth="1"><title>{`${data.labels[s.i]}: ${fmt(s.v)}`}</title></path>)}
      {shown.map((s, k) => (
        <g key={s.i} transform={`translate(360, ${24 + k * 20})`}>
          <rect width="10" height="10" fill={PALETTE[s.i % PALETTE.length]} />
          <text x="16" y="9" fill="currentColor">{`${short(data.labels[s.i], 34)}: ${fmt(s.v)} (${((s.v / total) * 100).toFixed(1)}%)`}</text>
        </g>
      ))}
      {slices.length > shown.length && <text x="360" y={24 + shown.length * 20 + 9} fill="currentColor">{`and ${slices.length - shown.length} more`}</text>}
    </g>
  );
}

/** SVG to PNG at twice the size, on white, with dark text, whatever the theme. */
async function downloadPng(svg: SVGSVGElement, filename: string): Promise<void> {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const vb = svg.viewBox.baseVal;
  clone.setAttribute("width", String(vb.width)); clone.setAttribute("height", String(vb.height));
  clone.style.color = "#1a1a1a";
  const bg = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  bg.setAttribute("width", "100%"); bg.setAttribute("height", "100%"); bg.setAttribute("fill", "#ffffff");
  clone.insertBefore(bg, clone.firstChild);
  const text = new XMLSerializer().serializeToString(clone).replaceAll("currentColor", "#1a1a1a");
  const url = URL.createObjectURL(new Blob([text], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const img = new Image();
    await new Promise<void>((ok, bad) => { img.onload = () => ok(); img.onerror = () => bad(new Error("the chart could not be drawn")); img.src = url; });
    const canvas = document.createElement("canvas");
    canvas.width = vb.width * 2; canvas.height = vb.height * 2;
    const ctx = canvas.getContext("2d"); if (!ctx) throw new Error("no canvas");
    ctx.scale(2, 2); ctx.drawImage(img, 0, 0);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/png"));
    if (!blob) throw new Error("no image");
    const a = document.createElement("a"); const href = URL.createObjectURL(blob);
    a.href = href; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 0);
  } finally { URL.revokeObjectURL(url); }
}
