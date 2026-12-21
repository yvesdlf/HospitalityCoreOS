// ---------------------------------------------------------------------------
// Procedures (DOC-003): written, approved by someone else, kept by version
// ---------------------------------------------------------------------------
// The page shows each procedure's approved text first, because that is the
// one people follow. A draft or a version waiting for approval sits under it,
// and older approved versions stay readable, since "what did it say on the
// day of the inspection" is a question with a date in it.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Check, Plus, Send } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { StatusChip } from "@/components/shared/status-chip";
import { useAuthStore } from "@/stores/auth-store";
import { isSupabaseConfigured } from "@/lib/supabase";
import {
  acknowledgeSop, createSop, decideSopVersion, fetchSops, issueSopToStaff, saveSopDraft, startSopVersion, submitSopVersion,
  type Sop, type SopVersion,
} from "@/data/sops";

const SECTIONS: { code: string; label: string }[] = [
  { code: "HYGIENE", label: "Hygiene" }, { code: "PRODUCTION", label: "Production" }, { code: "RECIPES", label: "Recipes" },
  { code: "INVENTORY", label: "Inventory" }, { code: "HOUSEKEEPING", label: "Housekeeping" }, { code: "MAINTENANCE", label: "Maintenance" },
  { code: "PURCHASING", label: "Purchasing" }, { code: "PEOPLE", label: "People" }, { code: "ADMIN", label: "Administration" },
];
const sectionLabel = (c: string) => SECTIONS.find((s) => s.code === c)?.label ?? c;
const STATUS: Record<SopVersion["status"], { label: string; tone: "success" | "warning" | "neutral" }> = {
  DRAFT: { label: "Draft", tone: "neutral" }, PENDING: { label: "Waiting for approval", tone: "warning" },
  APPROVED: { label: "Approved", tone: "success" }, SUPERSEDED: { label: "Superseded", tone: "neutral" },
};
const said = (e: unknown) => (e instanceof Error ? e.message : String(e));
const day = (t: string | null) => (t ? t.slice(0, 10) : "");

export function SopsPage() {
  const me = useAuthStore((s) => s.session?.user?.id ?? null);
  const [sops, setSops] = useState<Sop[] | null>(null);
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const load = useCallback(() => {
    if (!isSupabaseConfigured) { setSops([]); return; }
    fetchSops(me).then(setSops).catch((e) => { setSops([]); toast.error("Could not load procedures", { description: said(e) }); });
  }, [me]);
  useEffect(load, [load]);
  const shown = useMemo(() => (sops ?? []).filter((s) => `${s.code} ${s.title}`.toLowerCase().includes(q.trim().toLowerCase())), [sops, q]);
  const waiting = (sops ?? []).filter((s) => s.versions.some((v) => v.status === "PENDING")).length;

  return (
    <div className="space-y-4">
      <PageHeader title="Procedures" description="Standard operating procedures. Each version is approved by someone other than its writer before it is followed, and old versions stay readable.">
        <Button onClick={() => setAdding((v) => !v)}><Plus className="mr-1 size-4" />New procedure</Button>
      </PageHeader>
      {adding && <NewSop onDone={() => { setAdding(false); load(); }} />}
      <div className="flex flex-wrap items-center gap-3">
        <Input aria-label="Search procedures" placeholder="Search code or title" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-sm" />
        {waiting > 0 && <span className="text-sm text-status-warning">{waiting} waiting for approval</span>}
      </div>
      {sops === null ? <p className="text-sm text-muted-foreground">Loading…</p>
        : shown.length === 0 ? <p className="text-sm text-muted-foreground">{sops.length === 0 ? "No procedures yet. Write the first one with New procedure." : "Nothing matches."}</p>
        : shown.map((s) => <SopCard key={s.id} sop={s} onChange={load} />)}
    </div>
  );
}

function NewSop({ onDone }: { onDone: () => void }) {
  const [section, setSection] = useState("HYGIENE");
  const [code, setCode] = useState("");
  const [title, setTitle] = useState("");
  const [critical, setCritical] = useState(false);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Card data-testid="new-sop">
      <CardHeader><CardTitle className="text-base">New procedure</CardTitle></CardHeader>
      <CardContent>
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => {
          e.preventDefault();
          if (!code.trim() || !title.trim()) return;
          setBusy(true);
          createSop({ sectionCode: section, code, title, critical, body })
            .then(() => { toast.success("Saved as a draft"); onDone(); })
            .catch((err) => toast.error("Not saved", { description: said(err) })).finally(() => setBusy(false));
        }}>
          <div className="space-y-1"><Label htmlFor="sop-code">Code</Label><Input id="sop-code" value={code} maxLength={20} onChange={(e) => setCode(e.target.value)} placeholder="e.g. HYG-04" /></div>
          <div className="space-y-1"><Label htmlFor="sop-title">Title</Label><Input id="sop-title" value={title} maxLength={160} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Cooling cooked rice" /></div>
          <div className="space-y-1">
            <Label htmlFor="sop-section">Section</Label>
            <select id="sop-section" className="h-9 w-full rounded-md border bg-transparent px-2 text-sm" value={section} onChange={(e) => setSection(e.target.value)}>
              {SECTIONS.map((s) => <option key={s.code} value={s.code}>{s.label}</option>)}
            </select>
          </div>
          <label className="flex items-center gap-2 self-end text-sm">
            <input type="checkbox" checked={critical} onChange={(e) => setCritical(e.target.checked)} />
            Critical: everyone reads and acknowledges it
          </label>
          <div className="space-y-1 sm:col-span-2"><Label htmlFor="sop-body">Procedure</Label><Textarea id="sop-body" rows={8} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Step by step, as it is done." /></div>
          <div className="sm:col-span-2"><Button type="submit" disabled={busy || !code.trim() || !title.trim()}>Save draft</Button></div>
        </form>
      </CardContent>
    </Card>
  );
}

function SopCard({ sop, onChange }: { sop: Sop; onChange: () => void }) {
  const approved = sop.versions.find((v) => v.status === "APPROVED") ?? null;
  const open = sop.versions.find((v) => v.status === "DRAFT" || v.status === "PENDING") ?? null;
  const older = sop.versions.filter((v) => v.status === "SUPERSEDED");
  const act = (p: Promise<unknown>, ok: string) => p.then(() => { toast.success(ok); onChange(); }).catch((e) => toast.error("Not done", { description: said(e) }));
  return (
    <Card data-testid="sop">
      <CardHeader className="pb-2">
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          <span className="font-mono text-sm text-muted-foreground">{sop.code}</span>{sop.title}
          <span className="text-xs font-normal text-muted-foreground">{sectionLabel(sop.sectionCode)}</span>
          {sop.critical && <StatusChip tone="danger">Critical</StatusChip>}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {approved ? (
          <section aria-label={`Approved version ${approved.versionNo}`}>
            <p className="mb-1 text-xs text-muted-foreground">
              Version {approved.versionNo}, approved {day(approved.approvedAt)} by {approved.decidedByEmail ?? "an approver"}, written by {approved.authorEmail ?? "unknown"}.
              {" "}{approved.acknowledgements} acknowledged{approved.issuedToStaff ? "; issued to staff" : ""}.
            </p>
            <p className="whitespace-pre-wrap rounded-md bg-muted/40 p-3">{approved.body}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {approved.acknowledgedByMe
                ? <span className="flex items-center gap-1 text-xs text-status-success"><Check className="size-3.5" />You acknowledged this version</span>
                : <Button size="sm" variant="outline" onClick={() => act(acknowledgeSop(approved.id), "Acknowledged")}>I have read this version</Button>}
              {sop.critical && !approved.issuedToStaff && (
                <Button size="sm" variant="outline" onClick={() => act(issueSopToStaff(approved.id), "Issued to staff for acknowledgement")}>
                  <Send className="mr-1 size-3.5" />Issue to staff
                </Button>
              )}
              {!open && <Button size="sm" variant="ghost" onClick={() => act(startSopVersion(sop.id, approved.body), "New draft started")}>Start a new version</Button>}
            </div>
          </section>
        ) : !open && <p className="text-muted-foreground">No approved version yet.</p>}
        {open && <OpenVersion version={open} onChange={onChange} />}
        {older.length > 0 && (
          <details>
            <summary className="cursor-pointer text-xs text-muted-foreground">Earlier versions ({older.length})</summary>
            {older.map((v) => (
              <div key={v.id} className="mt-2">
                <p className="text-xs text-muted-foreground">Version {v.versionNo}, approved {day(v.approvedAt)} by {v.decidedByEmail ?? "an approver"}, {v.acknowledgements} acknowledged</p>
                <p className="whitespace-pre-wrap rounded-md border p-2 text-muted-foreground">{v.body}</p>
              </div>
            ))}
          </details>
        )}
      </CardContent>
    </Card>
  );
}

function OpenVersion({ version, onChange }: { version: SopVersion; onChange: () => void }) {
  const myEmail = useAuthStore((s) => s.session?.user?.email ?? null);
  // The database refuses whoever wrote, last edited or sent it (0281); the
  // screen says so rather than offering a button that will fail.
  const mine = !!myEmail && [version.authorEmail, version.lastEditedByEmail, version.submittedByEmail]
    .some((e) => e?.toLowerCase() === myEmail.toLowerCase());
  const [body, setBody] = useState(version.body);
  const [note, setNote] = useState("");
  const draft = version.status === "DRAFT";
  const act = (p: Promise<unknown>, ok: string) => p.then(() => { toast.success(ok); onChange(); }).catch((e) => toast.error("Not done", { description: said(e) }));
  return (
    <section className="space-y-2 rounded-md border border-dashed p-3" aria-label={`Version ${version.versionNo}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">Version {version.versionNo}</span>
        <StatusChip tone={STATUS[version.status].tone}>{STATUS[version.status].label}</StatusChip>
        <span className="text-xs text-muted-foreground">by {version.authorEmail ?? "unknown"}{version.lastEditedByEmail && version.lastEditedByEmail !== version.authorEmail ? `, last edited by ${version.lastEditedByEmail}` : ""}</span>
      </div>
      {draft && version.decisionNote && (
        <p className="rounded-md bg-status-warning-soft px-2 py-1 text-xs">Sent back by {version.decidedByEmail}: {version.decisionNote}</p>
      )}
      {draft ? (
        <>
          <Textarea aria-label={`Text of version ${version.versionNo}`} rows={8} value={body} onChange={(e) => setBody(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={body === version.body} onClick={() => act(saveSopDraft(version.id, body), "Draft saved")}>Save draft</Button>
            <Button size="sm" disabled={body !== version.body || !body.trim()} onClick={() => act(submitSopVersion(version.id), "Sent for approval")}>Send for approval</Button>
            {body !== version.body && <span className="self-center text-xs text-muted-foreground">Save the draft before sending it.</span>}
          </div>
        </>
      ) : (
        <>
          <p className="whitespace-pre-wrap rounded-md bg-muted/40 p-3">{version.body}</p>
          <p className="text-xs text-muted-foreground">Sent {day(version.submittedAt)}. The executive chef or deputy approves kitchen procedures; an admin approves the rest. Never the writer.</p>
          {mine ? <p className="text-xs text-muted-foreground">You wrote, edited or sent this version, so someone else approves it.</p> : <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={() => act(decideSopVersion(version.id, true), "Approved")}>Approve</Button>
            <Input aria-label="What needs changing" placeholder="What needs changing" value={note} onChange={(e) => setNote(e.target.value)} className="h-8 max-w-xs" />
            <Button size="sm" variant="outline" disabled={!note.trim()} onClick={() => act(decideSopVersion(version.id, false, note), "Sent back")}>Send back</Button>
          </div>}
        </>
      )}
    </section>
  );
}
