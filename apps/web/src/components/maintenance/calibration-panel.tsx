// ---------------------------------------------------------------------------
// Calibration: what is due, and recording a check (AST-005)
// ---------------------------------------------------------------------------
// A failed check stays at the top until a check passes, however recent it
// was: a probe that read wrong this morning is the most urgent thing here.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusChip, type StatusTone } from "@/components/shared/status-chip";
import { PermissionGate } from "@/components/shared/permission-gate";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  fetchCalibrationDue, recordCalibration, saveCalibrationPlan, METHOD_LABEL, METHOD_REFERENCE,
  type CalibrationDue, type CalibrationMethod, type CalibrationStatus,
} from "@/data/calibration";
import type { AssetRow } from "@/data/repository";

const ORDER: CalibrationStatus[] = ["FAILED", "OVERDUE", "NEVER", "DUE_SOON", "OK"];
const TONE: Record<CalibrationStatus, StatusTone> = {
  FAILED: "danger", OVERDUE: "danger", NEVER: "warning", DUE_SOON: "warning", OK: "success",
};
const WORD: Record<CalibrationStatus, string> = {
  FAILED: "failed", OVERDUE: "overdue", NEVER: "never checked", DUE_SOON: "due soon", OK: "in date",
};

export function CalibrationPanel({ assets }: { assets: AssetRow[] }) {
  const [rows, setRows] = useState<CalibrationDue[]>([]);
  const [checking, setChecking] = useState<CalibrationDue | null>(null);
  const [planFor, setPlanFor] = useState("");

  const load = useCallback(async () => {
    try { setRows(await fetchCalibrationDue()); }
    catch (err) { toast.error("Could not load calibration", { description: err instanceof Error ? err.message : String(err) }); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const sorted = [...rows].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || a.dueOn.localeCompare(b.dueOn));
  const unplanned = assets.filter((a) => a.status !== "DISPOSED" && !rows.some((r) => r.assetId === a.id));

  return (
    <div className="space-y-4" data-testid="calibration-panel">
      <p className="text-sm text-muted-foreground">
        Probes and scales checked on a schedule. The default is the Safer Food Better Business probe check:
        monthly, reading within 1 °C of iced or boiling water. A failed check raises a serious incident.
      </p>
      {sorted.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing is scheduled for calibration yet.</p>
      ) : (
        <ul className="divide-y rounded-lg border text-sm">
          {sorted.map((r) => (
            <li key={r.assetId} className="flex flex-wrap items-center justify-between gap-3 p-3" data-testid="calibration-row">
              <div>
                <div className="font-medium">{r.name} <span className="font-mono text-xs text-muted-foreground">{r.code}</span></div>
                <div className="text-xs text-muted-foreground">
                  Every {r.intervalDays} days, within {r.tolerance} {r.unit} · {METHOD_LABEL[r.method]}
                  {r.lastCheckedOn ? ` · last ${r.lastCheckedOn}` : ""} · due {r.dueOn}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <StatusChip tone={TONE[r.status]}>{WORD[r.status]}</StatusChip>
                <PermissionGate>
                  <Button size="sm" variant="outline" onClick={() => setChecking(r)}>Record a check</Button>
                </PermissionGate>
              </div>
            </li>
          ))}
        </ul>
      )}
      {unplanned.length > 0 && (
        <PermissionGate>
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <Label htmlFor="cal-asset">Schedule an asset</Label>
              <select id="cal-asset" className="block h-9 rounded-md border bg-background px-2 text-sm"
                value={planFor} onChange={(e) => setPlanFor(e.target.value)}>
                <option value="">Choose…</option>
                {unplanned.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.code})</option>)}
              </select>
            </div>
            <Button size="sm" disabled={!planFor} onClick={async () => {
              try {
                await saveCalibrationPlan({ assetId: planFor, intervalDays: 30, tolerance: 1, method: "ICE_POINT" });
                setPlanFor(""); await load();
              } catch (err) { toast.error("Not scheduled", { description: err instanceof Error ? err.message : String(err) }); }
            }}>Schedule monthly</Button>
          </div>
        </PermissionGate>
      )}
      {checking && <CheckDialog row={checking} onClose={() => setChecking(null)} onDone={load} />}
    </div>
  );
}

function CheckDialog({ row, onClose, onDone }: { row: CalibrationDue; onClose: () => void; onDone: () => void }) {
  const [method, setMethod] = useState<CalibrationMethod>(row.method);
  const [reference, setReference] = useState(String(METHOD_REFERENCE[row.method] ?? ""));
  const [reading, setReading] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Check {row.name}</DialogTitle>
          <DialogDescription>Passes if the reading is within {row.tolerance} {row.unit} of the reference.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div>
            <Label htmlFor="cal-method">Method</Label>
            <select id="cal-method" className="block h-9 w-full rounded-md border bg-background px-2 text-sm" value={method}
              onChange={(e) => {
                const m = e.target.value as CalibrationMethod;
                setMethod(m);
                if (METHOD_REFERENCE[m] !== undefined) setReference(String(METHOD_REFERENCE[m]));
              }}>
              {(Object.keys(METHOD_LABEL) as CalibrationMethod[]).map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label htmlFor="cal-ref">Reference ({row.unit})</Label>
              <Input id="cal-ref" inputMode="decimal" value={reference} onChange={(e) => setReference(e.target.value)} /></div>
            <div><Label htmlFor="cal-reading">It read ({row.unit})</Label>
              <Input id="cal-reading" inputMode="decimal" value={reading} onChange={(e) => setReading(e.target.value)} /></div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={busy || reading.trim() === "" || reference.trim() === "" || Number.isNaN(Number(reading)) || Number.isNaN(Number(reference))}
            onClick={async () => {
              setBusy(true);
              try {
                const { passed } = await recordCalibration({
                  assetId: row.assetId, method, referenceValue: Number(reference), reading: Number(reading), note: null,
                });
                if (passed) toast.success("Passed");
                else toast.error("Failed: a serious incident has been raised", {
                  description: "Take it out of use, and review the readings taken with it since its last pass.",
                });
                onClose(); onDone();
              } catch (err) {
                toast.error("Not recorded", { description: err instanceof Error ? err.message : String(err) });
              } finally { setBusy(false); }
            }}>Record</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
