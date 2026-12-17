// ---------------------------------------------------------------------------
// Today's log (LOG-003)
// ---------------------------------------------------------------------------
// One per venue per day (0199). Header, the person in charge of each service,
// a summary, and notes by department. The day's handovers are shown here, not
// retyped (docs/modules/daily-logs/REUSE.md).
//
// Typing is kept on the device until the database has it (engine/daily-log.ts),
// because a log is written at the end of a long night, often on a phone with no
// signal. The line under each box says "Saved" only when the database said so.
// ---------------------------------------------------------------------------

import { LogHistory } from "@/components/daily-log/log-history";
import { BriefingsCard } from "@/components/daily-log/briefings-card";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { BookOpenText, ChevronLeft, ChevronRight, Loader2, Plus, Printer, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusChip } from "@/components/shared/status-chip";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  addDailyLogNote, addDailyLogPeriod, deleteDailyLogNote, fetchDailyLog, removeDailyLogPeriod,
  saveDailyLogSummary, startDailyLog, updateDailyLogNote, type DailyLogDay,
} from "@/data/daily-log";
import { EventsCard } from "@/components/daily-log/events-card";
import { FiguresCard } from "@/components/daily-log/figures-card";
import { AddendaCard, ReopenLogButton, ShareLogButton, SubmitLogButton } from "@/components/daily-log/submit-and-addenda";
import { useCanWrite } from "@/components/shared/permission-gate";
import { fetchHandovers, type HandoverRow } from "@/data/operations";
import { fetchBusinessUnits } from "@/data/purchasing";
import { fetchEmployees } from "@/data/people";
import { draftKey, draftToRestore, saveStateLabel, type LocalDraft, type SaveState } from "@/engine/daily-log";
import { addDays, useToday } from "@/lib/today";
import { useAuthStore } from "@/stores/auth-store";
import { useCanWriteSection } from "@/stores/access-store";

function readDraft(key: string): LocalDraft | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as LocalDraft) : null;
  } catch {
    return null;
  }
}
function writeDraft(key: string, text: string) {
  try {
    localStorage.setItem(key, JSON.stringify({ text, savedAt: new Date().toISOString() } satisfies LocalDraft));
  } catch {
    // A full or blocked storage loses the device copy, not the text in the box.
  }
}
function dropDraft(key: string) {
  try { localStorage.removeItem(key); } catch { /* as above */ }
}

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

export function DailyLogPage() {
  const today = useToday();
  const [params, setParams] = useSearchParams();
  const onDate = /^\d{4}-\d{2}-\d{2}$/.test(params.get("date") ?? "") ? params.get("date")! : today;
  const orgId = useAuthStore((s) => s.activeOrg?.id ?? null);
  const canWrite = useCanWriteSection("DAILY_LOG");
  // Events are the forecast's (0107) and written under its rule, not the log's.
  const canWriteEvents = useCanWrite();

  const [day, setDay] = useState<DailyLogDay | null | undefined>(undefined);
  const [problem, setProblem] = useState<string | null>(null);
  const [units, setUnits] = useState<{ id: string; name: string }[]>([]);
  const [people, setPeople] = useState<{ id: string; name: string }[]>([]);
  const [handovers, setHandovers] = useState<HandoverRow[]>([]);

  const load = useCallback(async () => {
    try {
      setDay(await fetchDailyLog(onDate));
      setProblem(null);
    } catch (err) {
      setProblem(errorText(err));
      setDay(null);
    }
  }, [onDate]);

  useEffect(() => { setDay(undefined); void load(); }, [load]);

  useEffect(() => {
    // Each of these is somebody else's section. Without it the log still
    // works: departments fall back to "the venue", people to a typed name.
    fetchBusinessUnits().then((u) => setUnits(u.filter((x) => x.active).map((x) => ({ id: x.id, name: x.name })))).catch(() => setUnits([]));
    fetchEmployees().then((e) => setPeople(e.filter((x) => x.employmentStatus === "ACTIVE")
      .map((x) => ({ id: x.id, name: `${x.firstName} ${x.lastName}`.trim() })))).catch(() => setPeople([]));
  }, []);

  useEffect(() => {
    fetchHandovers(onDate).then((h) => setHandovers(h.filter((x) => x.onDate === onDate))).catch(() => setHandovers([]));
  }, [onDate]);

  const go = (d: string) => setParams(d === today ? {} : { date: d });

  async function start() {
    if (!orgId) return;
    try {
      await startDailyLog(orgId, onDate);
      await load();
    } catch (err) {
      toast.error("The log could not be started", { description: errorText(err) });
    }
  }

  const locked = day?.log.status === "SUBMITTED";
  const editable = Boolean(day) && !locked && canWrite;

  return (
    <div>
      <PageHeader title="Daily log" description="The venue's record of the day: who was in charge, what happened, and what needs following up.">
        <div className="flex items-center gap-1">
          <Button size="icon" variant="ghost" aria-label="Previous day" onClick={() => go(addDays(onDate, -1))}>
            <ChevronLeft className="size-4" />
          </Button>
          <Input type="date" aria-label="Day" className="h-9 w-40" value={onDate} max={today}
            onChange={(e) => e.target.value && go(e.target.value)} />
          <Button size="icon" variant="ghost" aria-label="Next day" disabled={onDate >= today} onClick={() => go(addDays(onDate, 1))}>
            <ChevronRight className="size-4" />
          </Button>
        </div>
      </PageHeader>

      {/* The briefing is given whether or not anybody has started the log. */}
      {orgId && <div className="mb-4"><BriefingsCard orgId={orgId} onDate={onDate} units={units} /></div>}

      {day === undefined ? (
        <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Reading the log…
        </div>
      ) : problem ? (
        <div role="alert" className="rounded-lg border p-4 text-sm">{problem}</div>
      ) : day === null ? (
        <EmptyState icon={BookOpenText} title={onDate === today ? "Nobody has started today's log" : "No log was kept for this day"}
          action={canWrite && orgId ? <Button onClick={() => void start()}><Plus className="mr-1 size-4" />Start the log</Button> : undefined}>
          {canWrite ? "One log per day for the whole venue. Anybody who can write it can start it." : "You can read the log, but not start one."}
        </EmptyState>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
          <div className="space-y-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-2">
                <CardTitle className="text-base">
                  {new Date(`${onDate}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
                </CardTitle>
                <div className="flex items-center gap-2">
                  <StatusChip tone={locked ? "success" : "neutral"}>{locked ? "Submitted" : "Draft"}</StatusChip>
                  {editable && <SubmitLogButton logId={day.log.id} onSubmitted={load} />}
                  {locked && canWrite && <ShareLogButton logId={day.log.id} />}
                  {locked && canWrite && <ReopenLogButton logId={day.log.id} onReopened={load} />}
                  <Button size="sm" variant="ghost" render={<Link to={`/daily-log/print?date=${onDate}`} />}>
                    <Printer className="mr-1 size-4" aria-hidden="true" />Print or PDF
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-1 text-sm text-muted-foreground">
                <p>Started by {day.log.startedByEmail ?? "a seed or an import"}.</p>
                {locked && <p>Submitted by {day.log.submittedByEmail} at {new Date(day.log.submittedAt!).toLocaleString()}.</p>}
              </CardContent>
            </Card>

            <FiguresCard logId={day.log.id} editable={editable} />

            <PeriodsCard day={day} editable={editable} people={people} onChanged={load} />

            <Card>
              <CardHeader><CardTitle className="text-base">Summary</CardTitle></CardHeader>
              <CardContent>
                {orgId && (
                  <SummaryBox key={`${day.log.id}-${onDate}-${day.log.status}`} orgId={orgId} day={day} editable={editable} />
                )}
              </CardContent>
            </Card>

            <NotesCard day={day} editable={editable} units={units} orgId={orgId} onChanged={load} />

            {locked && <AddendaCard logId={day.log.id} canWrite={canWrite} />}
          </div>

          <div className="space-y-4">
          <Card className="h-fit">
            <CardHeader><CardTitle className="text-base">The day's handovers</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              {handovers.length === 0 ? (
                <p className="text-muted-foreground">No handover you can see was written for this day.</p>
              ) : handovers.map((h) => (
                <div key={h.id} className="rounded-md border p-2">
                  <div className="font-medium">{h.unitName}{h.service ? ` · ${h.service}` : ""}</div>
                  <div className="text-xs text-muted-foreground">
                    {h.status === "PUBLISHED"
                      ? (h.acknowledgedByEmail ? `Read by ${h.acknowledgedByEmail}` : "Published, not yet acknowledged")
                      : "Still a draft"}
                  </div>
                  {h.summary && <p className="mt-1">{h.summary}</p>}
                </div>
              ))}
              <Link to="/handover" className="text-xs underline-offset-2 hover:underline">Open handovers</Link>
            </CardContent>
          </Card>
          <EventsCard onDate={onDate} canWrite={canWriteEvents} />
          </div>
        </div>
      )}
      {/* Outside the day's own layout: a day with no log is exactly when a
          person needs to find one that has (LOG-008). */}
      {orgId && day !== undefined && <div className="mt-6"><LogHistory orgId={orgId} onDate={onDate} today={today} go={go} /></div>}
    </div>
  );
}

function SummaryBox({ orgId, day, editable }: { orgId: string; day: DailyLogDay; editable: boolean }) {
  const key = draftKey(orgId, day.log.onDate, "summary");
  const restored = useMemo(() => draftToRestore(readDraft(key), day.log.summary, day.log.updatedAt), [key, day.log.summary, day.log.updatedAt]);
  const [text, setText] = useState(restored ?? day.log.summary ?? "");
  const [state, setState] = useState<SaveState>(day.log.status === "SUBMITTED" ? "locked" : restored !== null ? "on-device" : "saved");
  const timer = useRef<number | null>(null);
  const latest = useRef(text);

  const save = useCallback(async () => {
    const value = latest.current;
    setState("saving");
    try {
      await saveDailyLogSummary(day.log.id, value);
      if (latest.current === value) { dropDraft(key); setState("saved"); }
    } catch (err) {
      setState("on-device");
      if (navigator.onLine) toast.error("The summary could not be saved", { description: errorText(err) });
    }
  }, [day.log.id, key]);

  useEffect(() => {
    // A device copy restored on load goes up as soon as there is a connection.
    if (restored !== null && editable) void save();
    const back = () => { if (readDraft(key)) void save(); };
    window.addEventListener("online", back);
    return () => window.removeEventListener("online", back);
  }, [restored, editable, key, save]);

  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);

  return (
    <div className="space-y-1">
      <Textarea aria-label="Summary" rows={4} value={text} disabled={!editable}
        placeholder="How the day went, in a few lines."
        onChange={(e) => {
          setText(e.target.value);
          latest.current = e.target.value;
          writeDraft(key, e.target.value);
          setState("on-device");
          if (timer.current) window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => void save(), 800);
        }} />
      <p className="text-xs text-muted-foreground" data-testid="summary-state" aria-live="polite">{saveStateLabel(state)}</p>
    </div>
  );
}

function PeriodsCard({ day, editable, people, onChanged }: {
  day: DailyLogDay; editable: boolean; people: { id: string; name: string }[]; onChanged: () => Promise<void>;
}) {
  const [service, setService] = useState("");
  const [person, setPerson] = useState("");
  const [name, setName] = useState("");
  const byId = new Map(people.map((p) => [p.id, p.name]));

  async function add() {
    try {
      await addDailyLogPeriod(day.log.id, {
        service, personInChargeEmployeeId: person || null, personInChargeName: person ? null : name,
        sortOrder: day.periods.length,
      });
      setService(""); setPerson(""); setName("");
      await onChanged();
    } catch (err) {
      toast.error("The service could not be added", { description: errorText(err) });
    }
  }

  return (
    <Card>
      <CardHeader><CardTitle className="text-base">Who was in charge</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        {day.periods.length === 0 && <p className="text-sm text-muted-foreground">No service recorded yet.</p>}
        <ul className="space-y-1">
          {day.periods.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 text-sm">
              <span><strong>{p.service}</strong>: {p.personInChargeEmployeeId ? (byId.get(p.personInChargeEmployeeId) ?? "a member of staff") : p.personInChargeName}</span>
              {editable && (
                <Button size="icon" variant="ghost" aria-label={`Remove ${p.service}`}
                  onClick={() => removeDailyLogPeriod(p.id).then(onChanged).catch((err) => toast.error("Not removed", { description: errorText(err) }))}>
                  <Trash2 className="size-4" />
                </Button>
              )}
            </li>
          ))}
        </ul>
        {editable && (
          <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void add(); }}>
            <Input aria-label="Service" placeholder="Lunch, dinner…" className="h-9 w-36" value={service} onChange={(e) => setService(e.target.value)} />
            {people.length > 0 && (
              <select aria-label="Person in charge" className="h-9 rounded-md border bg-background px-2 text-sm" value={person}
                onChange={(e) => setPerson(e.target.value)}>
                <option value="">Somebody not on the staff list…</option>
                {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            )}
            {!person && (
              <Input aria-label="Name of the person in charge" placeholder="Name" className="h-9 w-44" value={name} onChange={(e) => setName(e.target.value)} />
            )}
            <Button type="submit" size="sm" disabled={!service.trim() || (!person && !name.trim())}>Add</Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

function NotesCard({ day, editable, units, orgId, onChanged }: {
  day: DailyLogDay; editable: boolean; units: { id: string; name: string }[]; orgId: string | null; onChanged: () => Promise<void>;
}) {
  const key = orgId ? draftKey(orgId, day.log.onDate, "new-note") : null;
  const [unit, setUnit] = useState("");
  const [body, setBody] = useState(() => (key ? readDraft(key)?.text ?? "" : ""));
  const name = new Map(units.map((u) => [u.id, u.name]));
  const groups = new Map<string, typeof day.notes>();
  for (const n of day.notes) {
    const k = n.businessUnitId ?? "";
    groups.set(k, [...(groups.get(k) ?? []), n]);
  }

  async function add() {
    try {
      await addDailyLogNote(day.log.id, unit || null, body);
      setBody("");
      if (key) dropDraft(key);
      await onChanged();
    } catch (err) {
      toast.error(navigator.onLine ? "The note could not be added" : "No connection: the note is kept on this device",
        { description: navigator.onLine ? errorText(err) : undefined });
    }
  }

  return (
    <Card>
      <CardHeader><CardTitle className="text-base">Notes by department</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        {day.notes.length === 0 && <p className="text-sm text-muted-foreground">No notes yet.</p>}
        {[...groups.entries()].map(([k, notes]) => (
          <section key={k} aria-label={k ? (name.get(k) ?? "A department") : "The venue"} className="space-y-2">
            <h3 className="text-sm font-medium">{k ? (name.get(k) ?? "A department") : "The venue"}</h3>
            {notes.map((n) => (
              <NoteRow key={n.id} id={n.id} body={n.body} by={n.writtenByEmail} editable={editable} onChanged={onChanged} />
            ))}
          </section>
        ))}
        {editable && (
          <form className="space-y-2 border-t pt-3" onSubmit={(e) => { e.preventDefault(); void add(); }}>
            <select aria-label="Department" className="h-9 rounded-md border bg-background px-2 text-sm" value={unit} onChange={(e) => setUnit(e.target.value)}>
              <option value="">The venue as a whole</option>
              {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
            <Textarea aria-label="New note" rows={3} value={body}
              onChange={(e) => { setBody(e.target.value); if (key) writeDraft(key, e.target.value); }} />
            <Button type="submit" size="sm" disabled={!body.trim()}><Plus className="mr-1 size-4" />Add note</Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

function NoteRow({ id, body, by, editable, onChanged }: {
  id: string; body: string; by: string | null; editable: boolean; onChanged: () => Promise<void>;
}) {
  const [text, setText] = useState(body);
  return (
    <div className="rounded-md border p-2 text-sm">
      {editable ? (
        <Textarea aria-label="Note" rows={2} value={text} onChange={(e) => setText(e.target.value)}
          onBlur={() => {
            if (text.trim() && text !== body) {
              updateDailyLogNote(id, text).then(onChanged).catch((err) => toast.error("The note could not be saved", { description: errorText(err) }));
            }
          }} />
      ) : (
        <p className="whitespace-pre-wrap">{body}</p>
      )}
      <div className="mt-1 flex items-center justify-between text-xs text-muted-foreground">
        <span>{by ?? "no sign-in recorded"}</span>
        {editable && (
          <Button size="sm" variant="ghost" onClick={() => deleteDailyLogNote(id).then(onChanged).catch((err) => toast.error("Not deleted", { description: errorText(err) }))}>
            <Trash2 className="mr-1 size-3.5" />Delete
          </Button>
        )}
      </div>
    </div>
  );
}
