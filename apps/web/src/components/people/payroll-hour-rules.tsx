// ---------------------------------------------------------------------------
// How the payroll file splits hours (PPL-007, 0266)
// ---------------------------------------------------------------------------
// Overtime past so many hours a day, and the night window. Hours on a public
// holiday come from the holiday list. These are hour counts for the payroll
// provider. What each kind is paid is left to the venue's contracts and its
// law, so nothing here sets a premium. A change applies to runs built after
// it; a run already built keeps its split.
// ---------------------------------------------------------------------------

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fetchPayrollHourRules, savePayrollHourRules, type PayrollHourRules } from "@/data/payroll";

export function PayrollHourRulesCard({ canWrite }: { canWrite: boolean }) {
  const [rules, setRules] = useState<PayrollHourRules | null>(null);
  const [form, setForm] = useState({ ot: "8", from: "22:00", to: "06:00" });

  async function load() {
    const r = await fetchPayrollHourRules();
    setRules(r);
    setForm({ ot: String(r.overtimeAfterHours), from: r.nightStarts, to: r.nightEnds });
  }
  useEffect(() => { void load().catch(() => setRules(null)); }, []);

  async function save() {
    try {
      await savePayrollHourRules({ overtimeAfterHours: Number(form.ot), nightStarts: form.from, nightEnds: form.to });
      toast.success("Hour rules saved", { description: "Runs built from now on use them." });
      await load();
    } catch (err) {
      toast.error("Not saved", { description: err instanceof Error ? err.message : String(err) });
    }
  }

  if (!rules) return null;
  return (
    <div className="rounded-md border p-3 text-sm" data-testid="payroll-hour-rules">
      <p className="font-medium">How hours are split in the file</p>
      <p className="text-muted-foreground">
        Overtime is the hours past {rules.overtimeAfterHours} in a day. Night is {rules.nightStarts} to {rules.nightEnds}, and it
        counts on top of the other kinds. Every hour on a public holiday is holiday. Ordinary, overtime and holiday add up to the hours.
        {rules.updatedByEmail ? ` Set by ${rules.updatedByEmail}, ${new Date(rules.updatedAt ?? "").toLocaleDateString()}.` : " These are the defaults."}
      </p>
      {canWrite && (
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className="grid gap-1">Overtime after (hours)
            <Input aria-label="Overtime after hours" type="number" min={1} max={24} step="0.5" value={form.ot} onChange={(e) => setForm({ ...form, ot: e.target.value })} className="w-24" />
          </label>
          <label className="grid gap-1">Night from
            <Input aria-label="Night from" type="time" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} className="w-28" />
          </label>
          <label className="grid gap-1">Night to
            <Input aria-label="Night to" type="time" value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} className="w-28" />
          </label>
          <Button variant="outline" onClick={() => void save()}>Save rules</Button>
        </div>
      )}
    </div>
  );
}
