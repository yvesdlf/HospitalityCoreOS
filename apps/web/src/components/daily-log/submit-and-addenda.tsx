// ---------------------------------------------------------------------------
// Submitting the day's log, and adding to it afterwards (LOG-006)
// ---------------------------------------------------------------------------
// Submit locks the log and everything under it (0199). After that the only
// way to say more is an addendum, signed and timed by the database, shown
// beneath the log so a reader sees what was written on the night and what
// was added later, never one rewritten as the other.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";
import { Lock } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import {
  addDailyLogAddendum, fetchDailyLogAddenda, submitDailyLog, type DailyLogAddendum,
} from "@/data/daily-log";

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

export function SubmitLogButton({ logId, onSubmitted }: { logId: string; onSubmitted: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  async function submit() {
    setBusy(true);
    try {
      await submitDailyLog(logId);
      setOpen(false);
      toast.success("Log submitted");
      await onSubmitted();
    } catch (err) {
      toast.error("The log was not submitted", { description: errorText(err) });
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}><Lock className="mr-1 size-4" aria-hidden="true" />Submit the log</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Submit the day's log?</DialogTitle>
            <DialogDescription>
              Once submitted, nothing in it can be changed, including by you. Anything you
              need to add or correct afterwards goes in an addendum with your name and the time.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>Keep editing</Button>
            <Button onClick={() => void submit()} disabled={busy}>Submit and lock</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function AddendaCard({ logId, canWrite }: { logId: string; canWrite: boolean }) {
  const [addenda, setAddenda] = useState<DailyLogAddendum[]>([]);
  const [body, setBody] = useState("");
  const load = useCallback(async () => {
    try { setAddenda(await fetchDailyLogAddenda(logId)); } catch { setAddenda([]); }
  }, [logId]);
  useEffect(() => { void load(); }, [load]);

  async function add() {
    try {
      await addDailyLogAddendum(logId, body);
      setBody("");
      await load();
    } catch (err) {
      toast.error("The addendum was not added", { description: errorText(err) });
    }
  }

  return (
    <Card>
      <CardHeader><CardTitle className="text-base">Added after submitting</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        {addenda.length === 0 && <p className="text-muted-foreground">Nothing has been added since the log was submitted.</p>}
        <ol className="space-y-2" aria-label="Addenda">
          {addenda.map((a) => (
            <li key={a.id} className="rounded-md border p-2">
              <p className="whitespace-pre-wrap">{a.body}</p>
              <p className="mt-1 text-xs text-muted-foreground">{a.writtenByEmail}, {new Date(a.createdAt).toLocaleString()}</p>
            </li>
          ))}
        </ol>
        {canWrite && (
          <form className="space-y-2 border-t pt-3" onSubmit={(e) => { e.preventDefault(); void add(); }}>
            <Textarea aria-label="Addendum" rows={2} value={body} onChange={(e) => setBody(e.target.value)}
              placeholder="A correction or something learned since. It is added, not edited in." />
            <Button type="submit" size="sm" disabled={!body.trim()}>Add to the log</Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
