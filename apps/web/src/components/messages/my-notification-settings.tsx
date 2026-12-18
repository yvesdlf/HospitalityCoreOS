// ---------------------------------------------------------------------------
// What reaches me (NOT-002)
// ---------------------------------------------------------------------------
// A person mutes the kinds they do not want counted, and sets their own quiet
// hours. Kinds the venue marks as always delivered are shown but cannot be
// muted: the database ignores a mute on them anyway (0221), and a switch that
// does nothing is worse than no switch.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  fetchMyPreferences, setKindMuted, setMyQuietHours, type MyPreferences,
} from "@/data/notification-prefs";

// The kinds a member of staff would recognise, in the order they meet them.
// Supplier-only kinds are left out; a member never receives those.
const KINDS: [string, string][] = [
  ["REQUISITION_SUBMITTED", "A requisition is waiting for approval"],
  ["REQUISITION_DECIDED", "A requisition was approved or refused"],
  ["ORDER_SENT", "An order went to a supplier"],
  ["DELIVERY_RECORDED", "A delivery was booked in"],
  ["DELIVERY_SHORT", "A delivery came short"],
  ["INVOICE_ON_HOLD", "An invoice is on hold"],
  ["PRICE_MOVED", "A supplier's price moved"],
  ["PRODUCT_DISCONTINUED", "A product was discontinued"],
  ["ALLERGENS_CHANGED", "An ingredient's allergens changed"],
  ["HACCP_BREACH", "A food-safety check failed"],
  ["HACCP_CRITICAL", "A critical food-safety failure"],
  ["REQUEST_UNANSWERED", "A request nobody answered"],
  ["LEAVE_REQUESTED", "Leave was requested"],
  ["LEAVE_DECIDED", "Leave was decided"],
  ["SHIFT_SWAP_TO_DECIDE", "A shift swap needs deciding"],
  ["CERTIFICATE_EXPIRING", "A certificate is expiring"],
  ["DOCUMENT_EXPIRING", "A document is expiring"],
  ["REPORT_READY", "A report is ready"],
];

export function MyNotificationSettings({ onChanged }: { onChanged: () => void }) {
  const [prefs, setPrefs] = useState<MyPreferences | null>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const p = await fetchMyPreferences();
      setPrefs(p);
      setFrom(p.quietFrom ?? "");
      setTo(p.quietTo ?? "");
    } catch (err) {
      toast.error("Could not load your settings", { description: err instanceof Error ? err.message : String(err) });
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function run(f: () => Promise<void>) {
    setBusy(true);
    try {
      await f();
      await load();
      onChanged();
    } catch (err) {
      toast.error("Could not save", { description: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  }

  if (!prefs) return <p className="text-sm text-muted-foreground">Loading…</p>;
  const halfSet = (from === "") !== (to === "");

  return (
    <div className="max-w-2xl space-y-8" data-testid="my-notifications">
      <section className="space-y-2">
        <h2 className="text-sm font-medium">Quiet hours</h2>
        <p className="text-sm text-muted-foreground">
          Your own, instead of the venue's. A window past midnight, such as 23:00 to 07:00, is fine.
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <Label htmlFor="qh-from" className="text-xs">From</Label>
            <Input id="qh-from" type="time" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="qh-to" className="text-xs">To</Label>
            <Input id="qh-to" type="time" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <Button variant="outline" disabled={busy || halfSet}
            onClick={() => void run(async () => {
              await setMyQuietHours(from || null, to || null);
              toast.success(from ? "Quiet hours saved" : "Quiet hours cleared");
            })}>
            Save quiet hours
          </Button>
        </div>
        {halfSet && <p className="text-sm text-status-danger">Give both times, or neither.</p>}
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-medium">What counts towards your badge</h2>
        <p className="text-sm text-muted-foreground">
          A muted kind still arrives in your inbox. It just stops adding to the number.
        </p>
        <ul className="divide-y rounded-md border">
          {KINDS.map(([kind, label]) => {
            const always = prefs.alwaysDeliver.has(kind);
            return (
              <li key={kind} className="flex items-center gap-3 px-3 py-2 text-sm">
                <label className="flex flex-1 items-center gap-3">
                  <input type="checkbox" disabled={busy || always}
                    checked={always || !prefs.muted.has(kind)}
                    onChange={(e) => void run(() => setKindMuted(kind, !e.target.checked))} />
                  <span>{label}</span>
                </label>
                {always && <span className="text-xs text-muted-foreground">Always: the venue says it cannot wait</span>}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
