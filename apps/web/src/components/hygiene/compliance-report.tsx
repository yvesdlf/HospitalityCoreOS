// ---------------------------------------------------------------------------
// HAC-008: how much of the HACCP schedule was kept
// ---------------------------------------------------------------------------
// Compliance is checks done by their deadline over checks that fell due.
// Late, missed and breaches are shown beside it rather than folded in, and a
// period where nothing had yet fallen due has no percentage at all (0243).
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fetchHaccpCompliance, type ComplianceGrain, type ComplianceRow } from "@/data/haccp-compliance";
import { useAuthStore } from "@/stores/auth-store";
import { useToday } from "@/lib/today";
import { datedFilename, downloadCsv, toCsv } from "@/lib/csv";

const SELECT = "h-9 rounded-md border bg-transparent px-2 text-sm";

function minusDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

export function ComplianceReport() {
  const orgId = useAuthStore((s) => s.activeOrg?.id ?? null);
  const today = useToday();
  const [from, setFrom] = useState(minusDays(today, 27));
  const [to, setTo] = useState(today);
  const [grain, setGrain] = useState<ComplianceGrain>("WEEK");
  const [rows, setRows] = useState<ComplianceRow[] | null>(null);

  const load = useCallback(async () => {
    if (!orgId) return;
    try { setRows(await fetchHaccpCompliance(orgId, from, to, grain)); }
    catch (e) { toast.error((e as Error).message); setRows([]); }
  }, [orgId, from, to, grain]);
  useEffect(() => { void load(); }, [load]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1"><Label htmlFor="cr-from">From</Label><Input id="cr-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
        <div className="space-y-1"><Label htmlFor="cr-to">To</Label><Input id="cr-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
        <div className="space-y-1">
          <Label htmlFor="cr-grain">By</Label>
          <select id="cr-grain" className={SELECT} value={grain} onChange={(e) => setGrain(e.target.value as ComplianceGrain)}>
            <option value="DAY">Day</option><option value="WEEK">Week</option><option value="MONTH">Month</option>
          </select>
        </div>
        <Button size="sm" variant="outline" disabled={!rows || rows.length === 0} onClick={() => rows && downloadCsv(datedFilename("haccp-compliance"), toCsv(
          ["Period from", "Place", "Due", "On time", "Late", "Missed", "Not yet due", "Breaches", "Compliance %"],
          rows.map((r) => [r.periodStart, r.place, r.due, r.onTime, r.late, r.missed, r.notYet, r.breaches, r.compliancePercent]),
        ))}>
          <Download className="size-4" aria-hidden="true" />CSV
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Compliance is checks done by their deadline, out of checks that fell due. A late check is done but not compliant.
        Checks not yet due are not counted.
      </p>
      {rows === null ? <p className="text-sm text-muted-foreground">Loading…</p> : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No checks were scheduled in this period.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Period from</TableHead><TableHead>Place</TableHead>
                <TableHead className="text-right">Compliance</TableHead>
                <TableHead className="text-right">On time</TableHead><TableHead className="text-right">Late</TableHead>
                <TableHead className="text-right">Missed</TableHead><TableHead className="text-right">Breaches</TableHead>
                <TableHead className="text-right">Not yet due</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={`${r.periodStart}-${r.businessUnitId ?? "venue"}`} data-testid="compliance-row">
                  <TableCell>{r.periodStart}</TableCell>
                  <TableCell>{r.place}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{r.compliancePercent === null ? "—" : `${r.compliancePercent} %`}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.onTime} of {r.due}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.late}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.missed}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.breaches}</TableCell>
                  <TableCell className="text-right tabular-nums text-muted-foreground">{r.notYet}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
