// ---------------------------------------------------------------------------
// Submitting the day's log, and adding to it afterwards (LOG-006)
// ---------------------------------------------------------------------------
// Submit locks the log and everything under it (0199). After that the only
// way to say more is an addendum, signed and timed by the database, shown
// beneath the log so a reader sees what was written on the night and what
// was added later, never one rewritten as the other.
//
// Nothing is locked for good (yves's standing rule, 0258): the executive chef
// can reopen a submitted log with a reason. The reopening is kept with who
// and when, and the log goes back to a draft to be submitted again.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";
import { Lock, LockOpen, Send } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import {
  addDailyLogAddendum, fetchDailyLogAddenda, reopenDailyLog, shareDailyLog, submitDailyLog, type DailyLogAddendum,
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
              Once submitted, it is locked. Anything you need to add or correct afterwards goes in an
              addendum with your name and the time. Only the executive chef can reopen it.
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

/**
 * Sharing tells the log's readers in the app, and goes out by email where the
 * venue has an email channel on (0202). The email carries no sales figures and
 * no single outlet's notes, and the dialog says so before anything is sent.
 */
export function ShareLogButton({ logId }: { logId: string }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  async function share() {
    setBusy(true);
    try {
      await shareDailyLog(logId, note);
      setOpen(false);
      setNote("");
      toast.success("Log shared", { description: "Its readers have a notice, and email goes where the venue has it switched on." });
    } catch (err) {
      toast.error("The log was not shared", { description: errorText(err) });
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}><Send className="mr-1 size-4" aria-hidden="true" />Share</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Share the day's log</DialogTitle>
            <DialogDescription>
              Everyone who may read the daily log gets a notice with the day in a few lines, and it is
              emailed if the venue has email switched on. Sales figures and notes for a single outlet
              stay on the log, for the people allowed to see them.
            </DialogDescription>
          </DialogHeader>
          <Textarea aria-label="Note to go with it" rows={2} value={note} onChange={(e) => setNote(e.target.value)}
            placeholder="Optional: what you want people to notice" />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={() => void share()} disabled={busy}>Share</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/**
 * Offered to everyone who can write the log, because whether the caller is
 * the executive chef is the database's question; a refusal says so.
 */
export function ReopenLogButton({ logId, onReopened }: { logId: string; onReopened: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  async function reopen() {
    setBusy(true);
    try {
      await reopenDailyLog(logId, reason);
      setOpen(false);
      setReason("");
      toast.success("Log reopened", { description: "It is a draft again. Submit it when it is right." });
      await onReopened();
    } catch (err) {
      toast.error("The log was not reopened", { description: errorText(err) });
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}><LockOpen className="mr-1 size-4" aria-hidden="true" />Reopen</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reopen the submitted log?</DialogTitle>
            <DialogDescription>
              Only the executive chef or their deputy can do this. The reason, your name and the time
              are kept with the log, and it goes back to a draft to be submitted again.
            </DialogDescription>
          </DialogHeader>
          <Input aria-label="Why it is being reopened" value={reason} onChange={(e) => setReason(e.target.value)}
            placeholder="For example: the fryer note named the wrong fryer" />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={() => void reopen()} disabled={busy || !reason.trim()}>Reopen the log</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
