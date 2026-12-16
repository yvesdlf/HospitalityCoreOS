// ---------------------------------------------------------------------------
// INC-003: the incident log
// ---------------------------------------------------------------------------
// The table has existed since 0104 with no screen, so incidents went back
// into the notebook behind the pass. This is the screen: report one, give it
// an owner and an action, photograph it, close it.
//
// What a reader sees is the policy's: injuries and illnesses only with
// People or to the person they happened to, the rest with Hygiene or
// Administration. Nothing here filters by kind for privacy, because a filter
// in the browser is not a control (AGENTS.md §1).
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useState } from "react";
import { ShieldAlert, Plus } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { MediaUpload } from "@/components/shared/media-upload";
import { CommentsThread } from "@/components/shared/comments-thread";
import { AttachmentGallery } from "@/components/shared/attachment-gallery";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { decideIncidentClose, fetchCloseDecisions, fetchIncidents, reportIncident, updateIncident, type CloseDecision, type Incident } from "@/data/incidents";
import { fetchEmployees, uploadAttachments, type StagedMedia } from "@/data/repository";
import {
  KIND_LABEL, SEVERITY_LABEL, STATUS_LABEL, closeOutProblems, isHealthKind, mayDecideClose, nextStatuses, reportProblems,
  tellsAdministrators, type IncidentKind, type IncidentSeverity, type IncidentStatus,
} from "@/engine/incidents";
import { ALLERGEN_SUBSTANCES } from "@/lib/allergens";
import { useAuthStore } from "@/stores/auth-store";
import { useCanWriteSection } from "@/stores/access-store";

const SELECT = "h-9 w-full rounded-md border bg-transparent px-2 text-sm";
const said = (e: unknown) => (e instanceof Error ? e.message : String(e));
type Person = { id: string; name: string; userId: string | null };

export function IncidentsPage() {
  const orgId = useAuthStore((s) => s.activeOrg?.id ?? null);
  const canWrite = useCanWriteSection("HYGIENE");
  const [rows, setRows] = useState<Incident[] | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [show, setShow] = useState<"OPEN" | "ALL">("OPEN");
  const [kind, setKind] = useState<IncidentKind | "">("");
  const [reporting, setReporting] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { setRows(await fetchIncidents()); } catch (e) { toast.error(said(e)); setRows([]); }
  }, []);
  useEffect(() => {
    void load();
    fetchEmployees().then((e) => setPeople(e.map((p) => ({ id: p.id, name: `${p.firstName} ${p.lastName}`, userId: p.userId ?? null })))).catch(() => setPeople([]));
  }, [load]);

  const shown = useMemo(() => (rows ?? []).filter((r) =>
    (show === "ALL" || (r.status !== "CLOSED" && r.status !== "WITHDRAWN")) && (!kind || r.kind === kind)), [rows, show, kind]);
  const nameOf = (id: string | null) => (id ? people.find((p) => p.id === id)?.name ?? "someone" : null);
  const current = rows?.find((r) => r.id === openId) ?? null;

  return (
    <div>
      <PageHeader title="Incidents" description="Guest complaints, allergen reactions, injuries, near misses and damage: recorded once, owned, and closed with what was done.">
        {canWrite && <Button onClick={() => setReporting(true)}><Plus aria-hidden="true" />Report an incident</Button>}
      </PageHeader>

      <div className="mb-3 flex flex-wrap gap-3">
        <div className="space-y-1">
          <Label htmlFor="inc-show">Show</Label>
          <select id="inc-show" className={SELECT} value={show} onChange={(e) => setShow(e.target.value as "OPEN" | "ALL")}>
            <option value="OPEN">Still open</option><option value="ALL">All</option>
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="inc-kind">Type</Label>
          <select id="inc-kind" className={SELECT} value={kind} onChange={(e) => setKind(e.target.value as IncidentKind | "")}>
            <option value="">Every type</option>
            {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
      </div>

      {rows === null ? <p className="text-sm text-muted-foreground">Loading…</p> : shown.length === 0 ? (
        <EmptyState icon={ShieldAlert} title={rows.length === 0 ? "No incidents recorded" : "Nothing matches"}>
          {rows.length === 0 ? "Injuries and illnesses are shown only to People and to the person concerned." : "Try showing all, or another type."}
        </EmptyState>
      ) : (
        <ul className="divide-y rounded-lg border">
          {shown.map((r) => (
            <li key={r.id} data-testid="incident-row">
              <button type="button" className="flex w-full flex-wrap items-center justify-between gap-2 p-3 text-left hover:bg-accent/50" onClick={() => setOpenId(r.id)}>
                <span className="min-w-0">
                  <span className="block font-medium">{r.summary}</span>
                  <span className="block text-xs text-muted-foreground">
                    {KIND_LABEL[r.kind]} · {new Date(r.occurredAt).toLocaleString()} · {r.ownerEmployeeId ? `owned by ${nameOf(r.ownerEmployeeId)}` : "no owner yet"}
                  </span>
                </span>
                <span className="flex gap-1">
                  <Badge variant={tellsAdministrators(r.severity) ? "destructive" : "outline"}>{SEVERITY_LABEL[r.severity]}</Badge>
                  <Badge variant="secondary">{STATUS_LABEL[r.status]}</Badge>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {reporting && orgId && (
        <ReportDialog orgId={orgId} people={people} onClose={() => setReporting(false)}
          onReported={(id) => { setReporting(false); void load().then(() => setOpenId(id)); }} />
      )}
      {current && (
        <IncidentDialog incident={current} people={people} canWrite={canWrite} nameOf={nameOf}
          onClose={() => setOpenId(null)} onChanged={load} />
      )}
    </div>
  );
}

function ReportDialog({ orgId, people, onClose, onReported }: { orgId: string; people: Person[]; onClose: () => void; onReported: (id: string) => void }) {
  const [kind, setKind] = useState<IncidentKind>("GUEST_COMPLAINT");
  const [severity, setSeverity] = useState<IncidentSeverity>("LOW");
  const [occurredAt, setOccurredAt] = useState(() => {
    const d = new Date(); d.setSeconds(0, 0);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });
  const [summary, setSummary] = useState("");
  const [detail, setDetail] = useState("");
  const [guestName, setGuestName] = useState("");
  const [guestContact, setGuestContact] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [media, setMedia] = useState<StagedMedia[]>([]);
  const [busy, setBusy] = useState(false);
  const problems = reportProblems({ kind, summary, allergens });
  const guestKind = kind === "GUEST_COMPLAINT" || kind === "ALLERGEN" || kind === "ILLNESS";

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Report an incident</DialogTitle>
          <DialogDescription>
            {isHealthKind(kind) ? "An injury or illness is health information: only People, and the person it happened to, will see it." : "Seen by Hygiene and Administration."}
            {tellsAdministrators(severity) && " Serious and critical incidents tell the administrators straight away."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1"><Label htmlFor="r-kind">Type</Label>
            <select id="r-kind" className={SELECT} value={kind} onChange={(e) => setKind(e.target.value as IncidentKind)}>
              {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select></div>
          <div className="space-y-1"><Label htmlFor="r-sev">Severity</Label>
            <select id="r-sev" className={SELECT} value={severity} onChange={(e) => setSeverity(e.target.value as IncidentSeverity)}>
              {Object.entries(SEVERITY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select></div>
          <div className="space-y-1 sm:col-span-2"><Label htmlFor="r-when">When it happened</Label>
            <Input id="r-when" type="datetime-local" value={occurredAt} onChange={(e) => setOccurredAt(e.target.value)} /></div>
          <div className="space-y-1 sm:col-span-2"><Label htmlFor="r-summary">What happened, in a line</Label>
            <Input id="r-summary" value={summary} onChange={(e) => setSummary(e.target.value)} /></div>
          <div className="space-y-1 sm:col-span-2"><Label htmlFor="r-detail">Detail</Label>
            <Textarea id="r-detail" value={detail} onChange={(e) => setDetail(e.target.value)} /></div>
          {kind === "ALLERGEN" && (
            <fieldset className="space-y-1 sm:col-span-2">
              <legend className="text-sm font-medium">Which allergen</legend>
              <div className="flex flex-wrap gap-2">
                {ALLERGEN_SUBSTANCES.map((a) => (
                  <label key={a.id} className="flex items-center gap-1 text-sm">
                    <input type="checkbox" checked={allergens.includes(a.id)}
                      onChange={(e) => setAllergens((cur) => e.target.checked ? [...cur, a.id] : cur.filter((x) => x !== a.id))} />
                    {a.name}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {guestKind && (
            <>
              <div className="space-y-1"><Label htmlFor="r-guest">Guest name</Label><Input id="r-guest" value={guestName} onChange={(e) => setGuestName(e.target.value)} /></div>
              <div className="space-y-1"><Label htmlFor="r-contact">Guest contact</Label><Input id="r-contact" value={guestContact} onChange={(e) => setGuestContact(e.target.value)} /></div>
            </>
          )}
          {(isHealthKind(kind) || kind === "NEAR_MISS") && (
            <div className="space-y-1 sm:col-span-2"><Label htmlFor="r-emp">Member of staff involved</Label>
              <select id="r-emp" className={SELECT} value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
                <option value="">Nobody on the staff, or a guest</option>
                {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select></div>
          )}
          <div className="sm:col-span-2"><MediaUpload value={media} onChange={setMedia} id="r-media" /></div>
        </div>
        {problems.length > 0 && summary !== "" && <ul className="text-sm text-status-danger">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={busy || problems.length > 0} onClick={async () => {
            setBusy(true);
            try {
              const id = await reportIncident(orgId, {
                kind, severity, occurredAt: new Date(occurredAt).toISOString(), summary, detail: detail.trim() || null,
                businessUnitId: null, employeeId: employeeId || null,
                guestName: guestKind ? guestName.trim() || null : null, guestContact: guestKind ? guestContact.trim() || null : null,
                allergens: kind === "ALLERGEN" ? allergens : [],
              });
              if (media.length) {
                try { await uploadAttachments("INCIDENT", id, media); }
                catch (e) { toast.error(`The incident is saved, but a photograph was not: ${said(e)}`); }
              }
              toast.success("Incident recorded");
              onReported(id);
            } catch (e) { toast.error(said(e)); } finally { setBusy(false); }
          }}>Record it</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function IncidentDialog({ incident: i, people, canWrite, nameOf, onClose, onChanged }: {
  incident: Incident; people: Person[]; canWrite: boolean; nameOf: (id: string | null) => string | null;
  onClose: () => void; onChanged: () => Promise<void>;
}) {
  const [owner, setOwner] = useState(i.ownerEmployeeId ?? "");
  const [action, setAction] = useState(i.actionTaken ?? "");
  const [reason, setReason] = useState("");
  const [media, setMedia] = useState<StagedMedia[]>([]);
  const [round, setRound] = useState(0);
  const [busy, setBusy] = useState(false);
  const [decisions, setDecisions] = useState<CloseDecision[]>([]);
  const [backNote, setBackNote] = useState("");
  // Two selectors, not one returning an object: a fresh object every render
  // makes the store think it changed, and the dialog re-renders for ever.
  const myEmail = useAuthStore((st) => st.session?.user.email ?? null);
  const myUserId = useAuthStore((st) => st.session?.user.id ?? null);
  const me = { email: myEmail, userId: myUserId };
  const ended = i.status === "CLOSED" || i.status === "WITHDRAWN";
  const editable = canWrite && !ended && i.status !== "ACTIONED";
  const canDecide = canWrite && mayDecideClose(
    { status: i.status, closeRequestedByEmail: i.closeRequestedByEmail, ownerUserId: people.find((p) => p.id === i.ownerEmployeeId)?.userId ?? null }, me);

  useEffect(() => { fetchCloseDecisions(i.id).then(setDecisions).catch(() => setDecisions([])); }, [i.id, i.status]);

  async function decide(decision: CloseDecision["decision"]) {
    if (decision === "REQUESTED") {
      const p = closeOutProblems({ actionTaken: action, ownerEmployeeId: owner || null });
      if (p.length) { toast.error(p.join(" ")); return; }
    }
    if (decision === "REJECTED" && backNote.trim() === "") { toast.error("Say what is still needed."); return; }
    setBusy(true);
    try {
      if (decision === "REQUESTED") await updateIncident(i.id, { ownerEmployeeId: owner || null, actionTaken: action.trim() || null });
      await decideIncidentClose(i.id, decision, decision === "REJECTED" ? backNote.trim() : null);
      toast.success(decision === "REQUESTED" ? "Put forward for closing; somebody else approves it" : decision === "APPROVED" ? "Incident closed" : "Sent back to investigating");
      setBackNote("");
      await onChanged();
    } catch (e) { toast.error(said(e)); } finally { setBusy(false); }
  }

  async function save(status?: IncidentStatus) {
    if (status === "WITHDRAWN" && reason.trim() === "") { toast.error("Say why it is being withdrawn."); return; }
    setBusy(true);
    try {
      await updateIncident(i.id, {
        ownerEmployeeId: owner || null, actionTaken: action.trim() || null,
        ...(status ? { status } : {}), ...(status === "WITHDRAWN" ? { withdrawnReason: reason.trim() } : {}),
      });
      toast.success(status ? `Marked ${STATUS_LABEL[status].toLowerCase()}` : "Saved");
      await onChanged();
    } catch (e) { toast.error(said(e)); } finally { setBusy(false); }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{i.summary}</DialogTitle>
          <DialogDescription>
            {KIND_LABEL[i.kind]} · {SEVERITY_LABEL[i.severity]} · {STATUS_LABEL[i.status]} · {new Date(i.occurredAt).toLocaleString()}
            {i.reportedByEmail && ` · reported by ${i.reportedByEmail}`}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          {i.detail && <p className="whitespace-pre-wrap">{i.detail}</p>}
          {i.allergens.length > 0 && (
            <p><span className="font-medium">Allergens: </span>
              {i.allergens.map((a) => ALLERGEN_SUBSTANCES.find((x) => x.id === a)?.name ?? a).join(", ")}</p>
          )}
          {(i.guestName || i.guestContact) && <p><span className="font-medium">Guest: </span>{[i.guestName, i.guestContact].filter(Boolean).join(", ")}</p>}
          {i.employeeId && <p><span className="font-medium">Staff involved: </span>{nameOf(i.employeeId)}</p>}
          {i.closedAt && <p><span className="font-medium">Closed </span>{new Date(i.closedAt).toLocaleString()} by {i.closedByEmail}</p>}
          {i.withdrawnReason && <p><span className="font-medium">Withdrawn: </span>{i.withdrawnReason}</p>}

          <div className="space-y-1"><Label htmlFor="i-owner">Follow-up owner</Label>
            <select id="i-owner" className={SELECT} value={owner} disabled={!editable} onChange={(e) => setOwner(e.target.value)}>
              <option value="">Nobody yet</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select></div>
          <div className="space-y-1"><Label htmlFor="i-action">What was done</Label>
            <Textarea id="i-action" value={action} disabled={!editable} onChange={(e) => setAction(e.target.value)} /></div>

          <div className="space-y-2">
            <h3 className="font-medium">Photographs</h3>
            <AttachmentGallery parentType="INCIDENT" parentId={i.id} round={round} />
            {editable && (
              <div className="flex flex-wrap items-end gap-2">
                <MediaUpload value={media} onChange={setMedia} id="i-media" label="Add photographs" />
                <Button size="sm" variant="outline" disabled={busy || media.length === 0} onClick={async () => {
                  setBusy(true);
                  try { await uploadAttachments("INCIDENT", i.id, media); setMedia([]); setRound((n) => n + 1); toast.success("Photographs added"); }
                  catch (e) { toast.error(said(e)); } finally { setBusy(false); }
                }}>Upload</Button>
              </div>
            )}
          </div>

          {i.status === "ACTIONED" && (
            <div role="status" className="rounded-md border p-3">
              Put forward for closing by {i.closeRequestedByEmail ?? "someone"}. Somebody else, who is not the owner, approves it
              {canDecide ? "." : "; you cannot decide this one."}
              {canDecide && (
                <div className="mt-2 space-y-2">
                  <Input aria-label="What is still needed" placeholder="If sending back: what is still needed" value={backNote} onChange={(e) => setBackNote(e.target.value)} />
                  <div className="flex gap-2">
                    <Button size="sm" disabled={busy} onClick={() => void decide("APPROVED")}>Approve and close</Button>
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => void decide("REJECTED")}>Send back</Button>
                  </div>
                </div>
              )}
            </div>
          )}
          <CommentsThread entityType="INCIDENT" entityId={i.id} />
          {decisions.length > 0 && (
            <div>
              <h3 className="font-medium">Close-out</h3>
              <ol className="text-xs text-muted-foreground" data-testid="close-decisions">
                {decisions.map((d) => (
                  <li key={d.id}>
                    {new Date(d.occurredAt).toLocaleString()}: {d.decision === "REQUESTED" ? "asked to close" : d.decision === "APPROVED" ? "approved" : "sent back"} by {d.actorEmail}
                    {d.actorRole && ` (${d.actorRole.toLowerCase()})`}{d.note && `: ${d.note}`}
                  </li>
                ))}
              </ol>
            </div>
          )}

          {editable && nextStatuses(i.status).includes("WITHDRAWN") && (
            <div className="space-y-1"><Label htmlFor="i-reason">Reason, if withdrawing</Label>
              <Input id="i-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reported twice, not an incident…" /></div>
          )}
        </div>
        {editable && (
          <DialogFooter className="flex-wrap gap-2">
            <Button variant="outline" disabled={busy} onClick={() => void save()}>Save</Button>
            {nextStatuses(i.status).map((s) => (
              <Button key={s} variant="outline" disabled={busy} onClick={() => void save(s)}>
                {s === "WITHDRAWN" ? "Withdraw" : `Mark ${STATUS_LABEL[s].toLowerCase()}`}
              </Button>
            ))}
            <Button disabled={busy} onClick={() => void decide("REQUESTED")}>Ask to close</Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
