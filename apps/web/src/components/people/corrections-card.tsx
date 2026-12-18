// ---------------------------------------------------------------------------
// Correcting a punch: asked for by one person, decided by another (0264)
// ---------------------------------------------------------------------------
// A punch is not edited. A correction is asked for, and the executive chef
// or the head of the person's department decides it; payroll and attendance
// then read the corrected figures. Nobody decides their own request or their
// own time, and a decision stays made. All of that is the database's, and
// its refusals are shown as written. An approved week is locked (0257), so a
// correction there waits until the week is reopened.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StatusChip } from "@/components/shared/status-chip";
import { PermissionGate } from "@/components/shared/permission-gate";
import {
  decideTimeCorrection, fetchWeekCorrections, fetchWeekPunches, requestTimeCorrection,
  type TimeCorrection, type WeekPunch,
} from "@/data/people";
import { useAuthStore } from "@/stores/auth-store";

const said = (e: unknown) => (e instanceof Error ? e.message : String(e));
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "–");
/** A datetime-local value in the browser's zone, and back to an instant. */
const toLocal = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const fromLocal = (v: string) => (v ? new Date(v).toISOString() : null);

export function CorrectionsCard({ weekStart, people, refreshKey }: {
  weekStart: string; people: { id: string; name: string }[]; refreshKey?: unknown;
}) {
  const orgId = useAuthStore((s) => s.activeOrg?.id ?? null);
  const [punches, setPunches] = useState<WeekPunch[]>([]);
  const [corrections, setCorrections] = useState<TimeCorrection[]>([]);
  const [punchId, setPunchId] = useState("");
  const [form, setForm] = useState({ inAt: "", outAt: "", breakMin: "", reason: "" });
  const names = useMemo(() => new Map(people.map((p) => [p.id, p.name])), [people]);

  const load = useCallback(async () => {
    const from = `${weekStart}T00:00:00Z`;
    const to = new Date(Date.parse(from) + 7 * 86_400_000).toISOString();
    const [p, c] = await Promise.all([fetchWeekPunches(from, to).catch(() => []), fetchWeekCorrections(from, to).catch(() => [])]);
    setPunches(p); setCorrections(c);
  }, [weekStart]);
  useEffect(() => { void load(); }, [load, refreshKey]);

  const closed = punches.filter((p) => p.clockOutAt);
  const chosen = closed.find((p) => p.id === punchId) ?? null;

  function choose(id: string) {
    setPunchId(id);
    const p = closed.find((x) => x.id === id);
    setForm({ inAt: toLocal(p?.clockInAt ?? null), outAt: toLocal(p?.clockOutAt ?? null), breakMin: String(p?.breakMinutes ?? ""), reason: "" });
  }

  async function ask() {
    if (!orgId || !chosen) return;
    try {
      const inAt = fromLocal(form.inAt), outAt = fromLocal(form.outAt);
      const br = form.breakMin.trim() === "" ? null : Number(form.breakMin);
      await requestTimeCorrection(orgId, {
        timeEntryId: chosen.id,
        // Compared as instants: the round trip through the picker writes the
        // same moment in another spelling, and that is not a correction.
        clockInAt: inAt && Date.parse(inAt) !== Date.parse(chosen.clockInAt) ? inAt : null,
        clockOutAt: outAt && Date.parse(outAt) !== Date.parse(chosen.clockOutAt ?? "") ? outAt : null,
        breakMinutes: br !== chosen.breakMinutes ? br : null,
        reason: form.reason.trim(),
      });
      toast.success("Correction asked for", { description: "The executive chef or the head of department decides it." });
      setPunchId("");
      await load();
    } catch (err) { toast.error("Not asked for", { description: said(err) }); }
  }

  async function decide(c: TimeCorrection, status: "APPROVED" | "REJECTED") {
    const note = status === "REJECTED" ? window.prompt("Why is it rejected?")?.trim() ?? "" : null;
    if (status === "REJECTED" && !note) return;
    try {
      await decideTimeCorrection(c.id, status, note);
      toast.success(status === "APPROVED" ? "Correction approved" : "Correction rejected");
      await load();
    } catch (err) { toast.error("Not decided", { description: said(err) }); }
  }

  return (
    <Card data-testid="time-corrections">
      <CardHeader className="pb-2"><CardTitle className="text-base">Corrections to punches</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        {corrections.length === 0 ? <p className="text-muted-foreground">No corrections this week.</p> : (
          <ul className="divide-y rounded-md border" aria-label="Corrections">
            {corrections.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-2 p-2" data-testid="time-correction">
                <span className="font-medium">{c.employeeId ? names.get(c.employeeId) ?? "Someone" : "Someone"}</span>
                <span className="text-muted-foreground">punch of {when(c.clockInAt)}:</span>
                <span>
                  {[c.correctedClockInAt && `in ${when(c.correctedClockInAt)}`, c.correctedClockOutAt && `out ${when(c.correctedClockOutAt)}`,
                    c.correctedBreakMinutes !== null && `break ${c.correctedBreakMinutes} min`].filter(Boolean).join(", ")}
                </span>
                <span className="text-muted-foreground">"{c.reason}", asked by {c.requestedByEmail}</span>
                {c.status === "REQUESTED" ? (
                  <PermissionGate>
                    <span className="ml-auto flex gap-1">
                      <Button size="sm" variant="outline" onClick={() => void decide(c, "APPROVED")}>Approve</Button>
                      <Button size="sm" variant="ghost" onClick={() => void decide(c, "REJECTED")}>Reject</Button>
                    </span>
                  </PermissionGate>
                ) : (
                  <span className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
                    <StatusChip tone={c.status === "APPROVED" ? "success" : "neutral"}>{c.status.toLowerCase()}</StatusChip>
                    {c.decidedByEmail}, {when(c.decidedAt)}{c.decisionNote ? `: ${c.decisionNote}` : ""}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
        <PermissionGate>
          <div className="space-y-2 border-t pt-3">
            <select aria-label="Punch to correct" className="w-full rounded-md border bg-background px-2 py-1" value={punchId} onChange={(e) => choose(e.target.value)}>
              <option value="">Correct a punch…</option>
              {closed.map((p) => <option key={p.id} value={p.id}>{names.get(p.employeeId) ?? "Someone"}: {when(p.clockInAt)} to {when(p.clockOutAt)}, break {p.breakMinutes} min</option>)}
            </select>
            {chosen && (
              <div className="grid gap-2 sm:grid-cols-5">
                <Input aria-label="Corrected clock-in" type="datetime-local" value={form.inAt} onChange={(e) => setForm({ ...form, inAt: e.target.value })} />
                <Input aria-label="Corrected clock-out" type="datetime-local" value={form.outAt} onChange={(e) => setForm({ ...form, outAt: e.target.value })} />
                <Input aria-label="Corrected break, minutes" type="number" min={0} value={form.breakMin} onChange={(e) => setForm({ ...form, breakMin: e.target.value })} />
                <Input aria-label="Why it is being corrected" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Reason" />
                <Button disabled={!form.reason.trim()} onClick={() => void ask()}>Ask for it</Button>
              </div>
            )}
          </div>
        </PermissionGate>
      </CardContent>
    </Card>
  );
}
