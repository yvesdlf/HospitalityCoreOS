// ---------------------------------------------------------------------------
// Cost history: compare any two daily snapshots (CST-007)
// ---------------------------------------------------------------------------
// "What did it cost in March, and what moved it?" The snapshots are taken
// daily and never changed, so a comparison made today and one made next year
// say the same thing about the same two days.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CurrencyDisplay } from "@/components/shared/currency-display";
import { PermissionGate } from "@/components/shared/permission-gate";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  compareCostSnapshots, fetchCostSnapshots, takeCostSnapshotNow,
  type CostComparisonRow, type CostSnapshot,
} from "@/data/cost-snapshots";
import { datedFilename, downloadCsv, toCsv } from "@/lib/csv";
import { formatPercent } from "@/lib/format";

const KIND: Record<CostComparisonRow["itemType"], string> = { dish: "Dishes", preparation: "Preparations", product: "Products" };

export function CostSnapshots() {
  const [snaps, setSnaps] = useState<CostSnapshot[]>([]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [kind, setKind] = useState<CostComparisonRow["itemType"]>("dish");
  const [rows, setRows] = useState<CostComparisonRow[] | null>(null);

  const load = useCallback(async () => {
    try {
      const s = await fetchCostSnapshots();
      setSnaps(s);
      // Newest against the one before it, the comparison most often wanted.
      if (s.length >= 2) { setTo((v) => v || s[0].id); setFrom((v) => v || s[1].id); }
    } catch (err) {
      toast.error("Could not load the snapshots", { description: err instanceof Error ? err.message : String(err) });
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!from || !to || from === to) { setRows(null); return; }
    let live = true;
    compareCostSnapshots(from, to)
      .then((r) => { if (live) setRows(r); })
      .catch((err) => toast.error("Could not compare", { description: err instanceof Error ? err.message : String(err) }));
    return () => { live = false; };
  }, [from, to]);

  // Only what moved, appeared or went: a dish whose cost stood still is not news.
  const shown = useMemo(() => (rows ?? []).filter((r) => r.itemType === kind
    && (r.inFrom !== r.inTo || (r.change !== null && Math.abs(r.change) >= 0.0001))), [rows, kind]);
  const label = (id: string) => snaps.find((s) => s.id === id)?.takenOn ?? "";

  return (
    <Card className="mt-6" data-testid="cost-snapshots">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="text-base">Cost history</CardTitle>
        <PermissionGate>
          <Button variant="outline" size="sm" onClick={async () => {
            try { await takeCostSnapshotNow(); await load(); toast.success("Today's snapshot is kept"); }
            catch (err) { toast.error("Not taken", { description: err instanceof Error ? err.message : String(err) }); }
          }}>Take today's now</Button>
        </PermissionGate>
      </CardHeader>
      <CardContent>
        <p className="mb-3 text-sm text-muted-foreground">
          Every cost is kept as it stood once a day, and a kept day is never changed. Pick two days to see what moved.
        </p>
        {snaps.length < 2 ? (
          <p className="text-sm text-muted-foreground">
            {snaps.length === 0 ? "No snapshot yet; the first is taken today." : "One day kept so far; a comparison needs two."}
          </p>
        ) : (
          <>
            <div className="mb-3 flex flex-wrap items-end gap-3">
              {([["snap-from", "From", from, setFrom], ["snap-to", "To", to, setTo]] as const).map(([id, text, value, set]) => (
                <div key={id}>
                  <Label htmlFor={id}>{text}</Label>
                  <select id={id} className="block h-9 rounded-md border bg-background px-2 text-sm" value={value}
                    onChange={(e) => set(e.target.value)}>
                    {snaps.map((s) => <option key={s.id} value={s.id}>{s.takenOn}</option>)}
                  </select>
                </div>
              ))}
              <div>
                <Label htmlFor="snap-kind">Show</Label>
                <select id="snap-kind" className="block h-9 rounded-md border bg-background px-2 text-sm" value={kind}
                  onChange={(e) => setKind(e.target.value as CostComparisonRow["itemType"])}>
                  {(Object.keys(KIND) as CostComparisonRow["itemType"][]).map((k) => <option key={k} value={k}>{KIND[k]}</option>)}
                </select>
              </div>
              <Button variant="outline" size="sm" disabled={!rows} onClick={() => {
                downloadCsv(datedFilename(`costs-${label(from)}-to-${label(to)}`), toCsv(
                  ["Kind", "Name", `Cost ${label(from)}`, `Cost ${label(to)}`, "Change", "Change %", `Food cost % ${label(from)}`, `Food cost % ${label(to)}`],
                  (rows ?? []).map((r) => [r.itemType, r.name, r.inFrom ? r.costFrom ?? "" : "not there", r.inTo ? r.costTo ?? "" : "not there",
                    r.change ?? "", r.changePercent ?? "", r.foodCostFrom ?? "", r.foodCostTo ?? ""])));
              }}>Download</Button>
            </div>
            {from === to ? (
              <p className="text-sm text-muted-foreground">Pick two different days.</p>
            ) : rows === null ? null : shown.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing in {KIND[kind].toLowerCase()} moved between these days.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{KIND[kind].slice(0, -1)}</TableHead>
                    <TableHead className="text-right">{label(from)}</TableHead>
                    <TableHead className="text-right">{label(to)}</TableHead>
                    <TableHead className="text-right">Change</TableHead>
                    {kind === "dish" && <TableHead className="text-right">Food cost</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shown.slice(0, 50).map((r) => (
                    <TableRow key={r.itemId} data-testid="snapshot-row">
                      <TableCell className="font-medium">{r.name}</TableCell>
                      <TableCell className="text-right">{r.inFrom ? <CurrencyDisplay value={r.costFrom ?? 0} /> : <span className="text-muted-foreground">not there</span>}</TableCell>
                      <TableCell className="text-right">{r.inTo ? <CurrencyDisplay value={r.costTo ?? 0} /> : <span className="text-muted-foreground">gone</span>}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {r.changePercent === null ? "" : `${r.changePercent > 0 ? "+" : ""}${formatPercent(r.changePercent)}`}
                      </TableCell>
                      {kind === "dish" && (
                        <TableCell className="text-right text-muted-foreground">
                          {r.foodCostFrom === null || r.foodCostTo === null ? "" : `${formatPercent(r.foodCostFrom)} → ${formatPercent(r.foodCostTo)}`}
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
