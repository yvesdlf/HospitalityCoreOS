// ---------------------------------------------------------------------------
// Correcting a food-safety reading (0259)
// ---------------------------------------------------------------------------
// Recording a new check is still the first answer to a wrong reading. This is
// for a reading typed wrong: the executive chef corrects it with a reason, the
// old reading is kept beside the new, and the record needs countersigning
// again. Offered to anybody who can write Hygiene; the database says who may.
// ---------------------------------------------------------------------------

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { correctHaccpRecord, type HaccpRecord } from "@/data/operations";

export function CorrectRecordButton({ record, onDone }: { record: HaccpRecord; onDone: () => Promise<void> | void }) {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [action, setAction] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  function start() {
    setValues(Object.fromEntries(Object.entries(record.values).map(([k, v]) => [k, v === null || v === undefined ? "" : String(v)])));
    setAction(record.correctiveAction ?? "");
    setReason("");
    setOpen(true);
  }

  async function save() {
    setBusy(true);
    try {
      // A number typed as a number stays a number, so the limits still read it.
      const typed = Object.fromEntries(Object.entries(values).map(([k, v]) => {
        const was = record.values[k];
        return [k, typeof was === "number" && v.trim() !== "" && !Number.isNaN(Number(v)) ? Number(v) : v];
      }));
      await correctHaccpRecord(record.id, typed, action.trim() || null, reason);
      toast.success("Record corrected", { description: "The old reading is kept. It needs countersigning again." });
      setOpen(false);
      await onDone();
    } catch (err) {
      toast.error("The record was not corrected", { description: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button size="sm" variant="ghost" onClick={start}>Correct</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Correct this reading?</DialogTitle>
            <DialogDescription>
              Only the executive chef or their deputy can correct a food-safety record. The old reading,
              the reason, your name and the time are kept, and it must be countersigned again. If the
              check itself was wrong, record a new check instead.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {Object.keys(values).map((k) => (
              <div key={k} className="space-y-1">
                <Label htmlFor={`fix-${k}`}>{k}</Label>
                <Input id={`fix-${k}`} value={values[k]} onChange={(e) => setValues({ ...values, [k]: e.target.value })} />
              </div>
            ))}
            <div className="space-y-1">
              <Label htmlFor="fix-action">What was done about it</Label>
              <Input id="fix-action" value={action} onChange={(e) => setAction(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="fix-reason">Why it is being corrected</Label>
              <Input id="fix-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={() => void save()} disabled={busy || !reason.trim()}>Correct the record</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
