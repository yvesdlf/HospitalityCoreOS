// ---------------------------------------------------------------------------
// LOG-008: finding a day, and setting it beside the same weekday
// ---------------------------------------------------------------------------
// Three views of the log's past: a month calendar (which days have a log
// and whether it was submitted), a search of what was written, and the
// day's covers and sales against the same weekday in the four weeks before.
// Sales the reader may not see are said to be hidden, not shown as nothing.
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { fetchLogHistory, searchLogs, type LogHistoryRow, type LogSearchHit } from "@/data/daily-log-history";
import { addDaysIso, compareSameWeekday, monthGrid, type CompareLine } from "@/engine/log-compare";
import { formatCurrency } from "@/lib/format";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function LogHistory({ orgId, onDate, today, go }: { orgId: string; onDate: string; today: string; go: (d: string) => void }) {
  const [month, setMonth] = useState(onDate.slice(0, 7));
  const [rows, setRows] = useState<LogHistoryRow[]>([]);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<LogSearchHit[] | null>(null);

  useEffect(() => { setMonth(onDate.slice(0, 7)); }, [onDate]);

  // The month shown plus the four weeks before the chosen day, in one read.
  const from = [`${month}-01`, addDaysIso(onDate, -28)].sort()[0];
  const to = [addDaysIso(`${month}-01`, 41), onDate].sort()[1];
  useEffect(() => {
    let live = true;
    fetchLogHistory(orgId, from, to).then((r) => live && setRows(r)).catch((e) => toast.error((e as Error).message));
    return () => { live = false; };
  }, [orgId, from, to]);

  const byDate = useMemo(() => new Map(rows.map((r) => [r.onDate, r])), [rows]);
  const [y, m] = month.split("-").map(Number);
  const grid = monthGrid(y, m);
  const cmp = compareSameWeekday(onDate, rows.map((r) => ({ onDate: r.onDate, covers: r.covers, netSales: r.netSales })));
  const shiftMonth = (n: number) => {
    const d = new Date(Date.UTC(y, m - 1 + n, 1));
    setMonth(d.toISOString().slice(0, 7));
  };

  return (
    <Card data-testid="log-history">
      <CardHeader><CardTitle className="text-base">History</CardTitle></CardHeader>
      <CardContent className="space-y-5">
        <section aria-label="Same weekday" className="space-y-1 text-sm">
          <h3 className="font-medium">
            Against the last four {new Date(`${onDate}T12:00:00`).toLocaleDateString(undefined, { weekday: "long" })}s
          </h3>
          <CompareRow label="Covers" line={cmp.covers} show={(v) => v} />
          <CompareRow label="Net sales" line={cmp.netSales} show={(v) => formatCurrency(v)} />
        </section>

        <section aria-label="Calendar" className="space-y-2">
          <div className="flex items-center justify-between">
            <Button size="icon" variant="ghost" aria-label="Previous month" onClick={() => shiftMonth(-1)}><ChevronLeft className="size-4" /></Button>
            <span className="text-sm font-medium">
              {new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(undefined, { month: "long", year: "numeric", timeZone: "UTC" })}
            </span>
            <Button size="icon" variant="ghost" aria-label="Next month" disabled={month >= today.slice(0, 7)} onClick={() => shiftMonth(1)}><ChevronRight className="size-4" /></Button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-xs">
            {WEEKDAYS.map((d) => <div key={d} className="text-muted-foreground">{d}</div>)}
            {grid.flat().map((d, i) => {
              if (!d) return <div key={`x${i}`} />;
              const r = byDate.get(d);
              const label = `${d}: ${r ? (r.status === "SUBMITTED" ? "submitted" : "draft") : "no log"}`;
              return (
                <button key={d} type="button" aria-label={label} title={label} disabled={d > today}
                  aria-current={d === onDate ? "date" : undefined}
                  onClick={() => go(d)}
                  className={`rounded-md border py-1 tabular-nums disabled:opacity-40 ${d === onDate ? "border-ring" : "border-transparent"} ${
                    r ? (r.status === "SUBMITTED" ? "bg-status-success-soft" : "bg-status-warning-soft") : "hover:bg-accent/50"}`}>
                  {Number(d.slice(8))}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground">Green: submitted. Amber: started, not submitted. Plain: no log kept.</p>
        </section>

        <section aria-label="Search the log" className="space-y-2">
          <form className="flex gap-2" onSubmit={(e) => {
            e.preventDefault();
            if (q.trim().length < 2) { setHits(null); return; }
            searchLogs(orgId, q).then(setHits).catch((err) => toast.error((err as Error).message));
          }}>
            <Input aria-label="Search the log" placeholder="Words in a summary, note or addendum" value={q} onChange={(e) => setQ(e.target.value)} />
            <Button type="submit" size="sm" variant="outline"><Search className="size-4" aria-hidden="true" />Search</Button>
          </form>
          {hits !== null && (hits.length === 0 ? <p className="text-sm text-muted-foreground">Nothing found.</p> : (
            <ul className="space-y-2 text-sm">
              {hits.map((h, i) => (
                <li key={`${h.logId}-${h.foundIn}-${i}`} data-testid="log-search-hit">
                  <button type="button" className="font-medium underline-offset-2 hover:underline" onClick={() => go(h.onDate)}>{h.onDate}</button>
                  <span className="ml-2 text-xs text-muted-foreground">{h.foundIn}</span>
                  <p className="text-muted-foreground">{h.excerpt}</p>
                </li>
              ))}
              {hits.length === 100 && <li className="text-xs text-muted-foreground">Showing the newest 100. Narrow the search to see older ones.</li>}
            </ul>
          ))}
        </section>
      </CardContent>
    </Card>
  );
}

function CompareRow({ label, line, show }: { label: string; line: CompareLine; show: (v: string) => string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2" data-testid={`compare-${label}`}>
      <span>{label}</span>
      <span className="tabular-nums">
        {line.today === null ? "not known or not shown" : show(line.today)}
        {line.average !== null && (
          <span className="text-muted-foreground">
            {" "}against {show(line.average)} average
            {line.changePercent !== null && ` (${Number(line.changePercent) >= 0 ? "+" : ""}${line.changePercent} %)`}
          </span>
        )}
        {line.average === null && <span className="text-muted-foreground"> · no earlier figure to compare</span>}
        {line.weeksMissing > 0 && line.average !== null && (
          <span className="text-muted-foreground"> · {line.weeksMissing} of 4 weeks had no figure</span>
        )}
      </span>
    </div>
  );
}
