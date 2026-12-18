// ---------------------------------------------------------------------------
// INS-007: tell me when yesterday's figure crosses a line
// ---------------------------------------------------------------------------
// Rules are checked each morning against the day before, as the person who
// set them, and a crossing arrives as a notice to that person (0245). A day
// with no figure raises nothing, and the dialog says so, so silence is not
// read as "all fine".
//
// Every venue also starts with three alerts on its critical control points
// (0275): any breach, any missed critical check, and fewer than 95 % done.
// They are the venue's, not one person's: anybody with Hygiene write can
// change the threshold, pause or remove them, and their notice goes to
// everybody who reads Hygiene.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";
import { BellRing, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  ALERT_METRICS, addMetricAlertRule, deleteMetricAlertRule, fetchMetricAlertRules, setMetricAlertEnabled, setMetricAlertThreshold,
  type AlertMetric, type MetricAlertRule,
} from "@/data/metric-alerts";
import { fetchBusinessUnits, type BusinessUnit } from "@/data/purchasing";
import { useAuthStore } from "@/stores/auth-store";
import { useCanWriteSection } from "@/stores/access-store";

const SELECT = "h-9 rounded-md border bg-transparent px-2 text-sm";

export function MetricAlertsButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <BellRing className="size-4" aria-hidden="true" />Alerts
      </Button>
      {open && <MetricAlertsDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function MetricAlertsDialog({ onClose }: { onClose: () => void }) {
  const orgId = useAuthStore((s) => s.activeOrg?.id ?? null);
  const me = useAuthStore((s) => s.session?.user.id ?? null);
  const [rules, setRules] = useState<MetricAlertRule[]>([]);
  const [units, setUnits] = useState<BusinessUnit[]>([]);
  const [metric, setMetric] = useState<AlertMetric>("LABOUR_PERCENT");
  const [comparator, setComparator] = useState<"ABOVE" | "BELOW">("ABOVE");
  const [threshold, setThreshold] = useState("");
  const [unit, setUnit] = useState("");
  const [busy, setBusy] = useState(false);
  const canHygiene = useCanWriteSection("HYGIENE");

  const load = useCallback(async () => {
    try { setRules(await fetchMetricAlertRules()); } catch (e) { toast.error((e as Error).message); }
  }, []);
  useEffect(() => { void load(); fetchBusinessUnits().then(setUnits).catch(() => setUnits([])); }, [load]);

  async function act(f: () => Promise<void>, ok: string) {
    setBusy(true);
    try { await f(); toast.success(ok); await load(); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  }
  const unitName = (id: string | null) => (id ? units.find((u) => u.id === id)?.name ?? "an outlet" : "the whole venue");

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Metric alerts</DialogTitle>
          <DialogDescription>
            Each morning yesterday's figures are checked against these lines, with what you may see, and a crossing comes to
            you as a notice. A day with no figures recorded raises nothing.
          </DialogDescription>
        </DialogHeader>
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => {
          e.preventDefault();
          if (!orgId) return;
          void act(async () => { await addMetricAlertRule(orgId, { businessUnitId: unit || null, metric, comparator, threshold: threshold.trim() }); setThreshold(""); }, "Alert added");
        }}>
          <div className="space-y-1">
            <Label htmlFor="ma-metric">When</Label>
            <select id="ma-metric" className={SELECT} value={metric} onChange={(e) => setMetric(e.target.value as AlertMetric)}>
              {Object.entries(ALERT_METRICS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="ma-unit">For</Label>
            <select id="ma-unit" className={SELECT} value={unit} onChange={(e) => setUnit(e.target.value)}>
              <option value="">The whole venue</option>
              {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="ma-cmp">Is</Label>
            <select id="ma-cmp" className={SELECT} value={comparator} onChange={(e) => setComparator(e.target.value as "ABOVE" | "BELOW")}>
              <option value="ABOVE">above</option><option value="BELOW">below</option>
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="ma-threshold">Threshold</Label>
            <Input id="ma-threshold" className="w-28" inputMode="decimal" value={threshold} onChange={(e) => setThreshold(e.target.value)} />
          </div>
          <Button size="sm" type="submit" disabled={busy || threshold.trim() === "" || !Number.isFinite(Number(threshold))}>Add alert</Button>
        </form>
        {rules.length === 0 ? <p className="text-sm text-muted-foreground">No alerts set.</p> : (
          <ul className="divide-y text-sm">
            {rules.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 py-2" data-testid="metric-alert">
                <div>
                  <div className={r.enabled ? "" : "text-muted-foreground line-through"}>
                    {ALERT_METRICS[r.metric]} for {unitName(r.businessUnitId)} {r.comparator === "ABOVE" ? "above" : "below"} {Number(r.threshold)}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {r.createdBy === null ? "Venue alert on a critical control point, sent to everybody in Hygiene" : `Set by ${r.createdByEmail}`}
                    {r.lastRaised ? `; last raised for ${r.lastRaised.onDate} at ${Number(r.lastRaised.value)}` : "; not raised yet"}
                  </div>
                </div>
                {(r.createdBy === me || (r.createdBy === null && canHygiene)) && (
                  <div className="flex gap-1">
                    {r.createdBy === null && <ThresholdEdit rule={r} busy={busy} onSave={(v) => void act(() => setMetricAlertThreshold(r.id, v), "Threshold saved")} />}
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => void act(() => setMetricAlertEnabled(r.id, !r.enabled), r.enabled ? "Paused" : "Resumed")}>
                      {r.enabled ? "Pause" : "Resume"}
                    </Button>
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => void act(() => deleteMetricAlertRule(r.id), "Removed")}>
                      <Trash2 className="size-4" aria-hidden="true" /><span className="sr-only">Remove alert</span>
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ThresholdEdit({ rule, busy, onSave }: { rule: MetricAlertRule; busy: boolean; onSave: (v: string) => void }) {
  const [v, setV] = useState(String(Number(rule.threshold)));
  const changed = v.trim() !== "" && Number.isFinite(Number(v)) && Number(v) !== Number(rule.threshold);
  return (
    <>
      <Input aria-label={`Threshold for ${ALERT_METRICS[rule.metric]}`} className="h-8 w-20" inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} />
      <Button size="sm" variant="outline" disabled={busy || !changed} onClick={() => onSave(v.trim())}>Save</Button>
    </>
  );
}
