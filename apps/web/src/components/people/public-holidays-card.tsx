// ---------------------------------------------------------------------------
// The venue's public holidays (PPL-005)
// ---------------------------------------------------------------------------
// Imported from the list the venue's authority publishes, or added one at a
// time. Nothing is built in (engine/public-holidays.ts says why). "Closed"
// matters in two places: a closed day is not taken from anybody's leave, and
// every hour worked on any listed holiday is holiday hours in payroll (0266).
// ---------------------------------------------------------------------------

import { venueToday } from "@/lib/today";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PermissionGate } from "@/components/shared/permission-gate";
import { planHolidayImport, type HolidayPlan } from "@/engine/public-holidays";
import {
  addPublicHolidays, deletePublicHoliday, fetchPublicHolidays, setPublicHolidayClosed, type PublicHoliday,
} from "@/data/people";
import { useAuthStore } from "@/stores/auth-store";

const said = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function PublicHolidaysCard({ onChanged }: { onChanged?: () => void }) {
  const orgId = useAuthStore((s) => s.activeOrg?.id ?? null);
  const [list, setList] = useState<PublicHoliday[]>([]);
  const [form, setForm] = useState({ on: "", name: "", closed: false });
  const [plan, setPlan] = useState<HolidayPlan | null>(null);
  const [showPast, setShowPast] = useState(false);
  const today = useMemo(() => venueToday(), []);

  const load = useCallback(async () => { setList(await fetchPublicHolidays().catch(() => [])); }, []);
  useEffect(() => { void load(); }, [load]);

  async function run(fn: () => Promise<unknown>, ok: string) {
    try { await fn(); toast.success(ok); await load(); onChanged?.(); } catch (err) { toast.error("Not saved", { description: said(err) }); }
  }

  async function readFile(file: File) {
    setPlan(planHolidayImport(await file.text(), list));
  }

  const shown = list.filter((h) => showPast || h.holidayOn >= today);

  return (
    <Card data-testid="public-holidays">
      <CardHeader className="pb-2"><CardTitle className="text-base">Public holidays</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-muted-foreground">
          A day the venue is closed is not taken from anybody's leave. Hours worked on any of these days are holiday hours in payroll.
        </p>
        {shown.length === 0 ? <p className="text-muted-foreground">No public holidays listed{showPast ? "" : " ahead"}.</p> : (
          <ul className="divide-y rounded-md border" aria-label="Public holidays">
            {shown.map((h) => (
              <li key={h.id} className="flex items-center gap-2 p-2">
                <span className="w-28 tabular-nums">{h.holidayOn}</span>
                <span className="flex-1">{h.name}</span>
                <span className="text-xs text-muted-foreground">{h.closed ? "closed" : "trading"}</span>
                <PermissionGate fallbackLabel="">
                  <Button size="sm" variant="ghost" aria-label={`Mark ${h.name} ${h.closed ? "trading" : "closed"}`}
                    onClick={() => void run(() => setPublicHolidayClosed(h.id, !h.closed), "Saved")}>
                    {h.closed ? "Mark trading" : "Mark closed"}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void run(() => deletePublicHoliday(h.id), "Removed")}>Remove</Button>
                </PermissionGate>
              </li>
            ))}
          </ul>
        )}
        <button type="button" className="text-xs underline" onClick={() => setShowPast((v) => !v)}>
          {showPast ? "Hide past days" : "Show past days"}
        </button>
        <PermissionGate>
          <div className="flex flex-wrap items-end gap-2 border-t pt-3">
            <Input aria-label="Holiday date" type="date" value={form.on} onChange={(e) => setForm({ ...form, on: e.target.value })} className="w-40" />
            <Input aria-label="Holiday name" placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-48" />
            <label className="flex items-center gap-1 text-xs">
              <input type="checkbox" checked={form.closed} onChange={(e) => setForm({ ...form, closed: e.target.checked })} /> closed
            </label>
            <Button variant="outline" disabled={!orgId || !form.on || !form.name.trim()}
              onClick={() => void run(async () => { await addPublicHolidays(orgId!, [{ holidayOn: form.on, name: form.name.trim(), closed: form.closed }]); setForm({ on: "", name: "", closed: false }); }, "Holiday added")}>
              Add
            </Button>
            <label className="ml-auto text-xs">
              Import a list (CSV: date, name, closed)
              <input type="file" accept=".csv,text/csv" aria-label="Import holidays" className="block"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) void readFile(f); e.target.value = ""; }} />
            </label>
          </div>
          {plan && (
            <div className="space-y-2 rounded-md border p-3" data-testid="holiday-import-preview">
              <p>
                {plan.add.length} to add, {plan.already.length} already listed, {plan.rejected.length} will not import.
              </p>
              {plan.rejected.length > 0 && (
                <ul className="list-disc pl-5 text-xs text-muted-foreground">
                  {plan.rejected.map((r) => <li key={r.line}>Line {r.line}: {r.reason}</li>)}
                </ul>
              )}
              <div className="flex gap-2">
                <Button size="sm" disabled={!orgId || plan.add.length === 0}
                  onClick={() => void run(async () => { await addPublicHolidays(orgId!, plan.add); setPlan(null); }, `${plan.add.length} holidays added`)}>
                  Add {plan.add.length}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setPlan(null)}>Cancel</Button>
              </div>
            </div>
          )}
        </PermissionGate>
      </CardContent>
    </Card>
  );
}
