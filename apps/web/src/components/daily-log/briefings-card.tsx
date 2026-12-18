// ---------------------------------------------------------------------------
// INC-001: the pre-shift briefing for the day shown
// ---------------------------------------------------------------------------
// Specials, what is off, who is in, what is on. One per outlet (or the
// whole venue) and service. Everybody reads it here and on My day; Handover
// writes it. It is told to the whole team, so a guest's detail is only what
// the pass needs ("table 4, nut allergy"), never their health history.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";
import { Megaphone, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { deleteBriefing, fetchBriefings, saveBriefing, type Briefing, type BriefingInput } from "@/data/briefings";
import { useCanWriteSection } from "@/stores/access-store";

const FIELDS: { key: keyof Pick<BriefingInput, "specials" | "offMenu" | "guests" | "events" | "notes">; label: string; hint: string }[] = [
  { key: "specials", label: "Specials", hint: "What is on that is not on the menu" },
  { key: "offMenu", label: "Off tonight", hint: "86'd dishes and short items" },
  { key: "guests", label: "Guests", hint: "VIPs, large tables, allergies at a booked table" },
  { key: "events", label: "On nearby", hint: "Events that will bring people in" },
  { key: "notes", label: "Anything else", hint: "" },
];

const EMPTY = (onDate: string): BriefingInput => ({
  businessUnitId: null, onDate, service: "", specials: null, offMenu: null, guests: null, events: null, notes: null,
});

export function BriefingsCard({ orgId, onDate, units }: { orgId: string; onDate: string; units: { id: string; name: string }[] }) {
  const canWrite = useCanWriteSection("HANDOVER");
  const [rows, setRows] = useState<Briefing[]>([]);
  const [editing, setEditing] = useState<{ id: string | null; draft: BriefingInput } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => fetchBriefings(onDate).then(setRows).catch((e) => toast.error((e as Error).message)), [onDate]);
  useEffect(() => { void load(); setEditing(null); }, [load]);

  const place = (id: string | null) => (id ? units.find((u) => u.id === id)?.name ?? "An outlet" : "Whole venue");
  const set = (k: keyof BriefingInput, v: string) =>
    setEditing((e) => (e ? { ...e, draft: { ...e.draft, [k]: k === "businessUnitId" ? v || null : k === "service" ? v : v || null } } : e));
  const empty = editing ? FIELDS.every((f) => !(editing.draft[f.key] ?? "").trim()) : true;

  return (
    <Card data-testid="briefings">
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle className="flex items-center gap-2 text-base"><Megaphone className="size-4" aria-hidden="true" />Pre-shift briefing</CardTitle>
        {canWrite && !editing && <Button size="sm" variant="outline" onClick={() => setEditing({ id: null, draft: EMPTY(onDate) })}>Write a briefing</Button>}
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {rows.length === 0 && !editing && <p className="text-muted-foreground">No briefing for this day.</p>}
        {rows.map((b) => (
          <div key={b.id} className="rounded-md border p-3" data-testid="briefing">
            <div className="flex items-start justify-between gap-2">
              <div className="font-medium">{place(b.businessUnitId)}{b.service && ` · ${b.service}`}</div>
              {canWrite && (
                <div className="flex gap-1">
                  <Button size="icon" variant="ghost" aria-label="Edit briefing" onClick={() => setEditing({ id: b.id, draft: { ...b } })}><Pencil className="size-4" /></Button>
                  <Button size="icon" variant="ghost" aria-label="Delete briefing" disabled={busy} onClick={async () => {
                    if (!window.confirm("Delete this briefing?")) return;
                    setBusy(true);
                    try { await deleteBriefing(b.id); await load(); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
                  }}><Trash2 className="size-4" /></Button>
                </div>
              )}
            </div>
            <dl className="mt-1 space-y-1">
              {FIELDS.filter((f) => b[f.key]).map((f) => (
                <div key={f.key}><dt className="inline font-medium">{f.label}: </dt><dd className="inline whitespace-pre-wrap">{b[f.key]}</dd></div>
              ))}
            </dl>
            <div className="mt-1 text-xs text-muted-foreground">{b.writtenByEmail}, {new Date(b.updatedAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</div>
          </div>
        ))}
        {editing && (
          <form className="space-y-2 rounded-md border p-3" onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try { await saveBriefing(orgId, editing.id, editing.draft); toast.success("Briefing saved"); setEditing(null); await load(); }
            catch (err) { toast.error((err as Error).message); } finally { setBusy(false); }
          }}>
            <div className="flex flex-wrap gap-2">
              <div className="space-y-1">
                <Label htmlFor="br-unit">For</Label>
                <select id="br-unit" className="h-9 rounded-md border bg-transparent px-2" value={editing.draft.businessUnitId ?? ""} onChange={(e) => set("businessUnitId", e.target.value)}>
                  <option value="">Whole venue</option>
                  {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="br-service">Service</Label>
                <Input id="br-service" className="w-36" placeholder="Lunch, dinner…" value={editing.draft.service} onChange={(e) => set("service", e.target.value)} />
              </div>
            </div>
            {FIELDS.map((f) => (
              <div key={f.key} className="space-y-1">
                <Label htmlFor={`br-${f.key}`}>{f.label}</Label>
                <Textarea id={`br-${f.key}`} rows={2} placeholder={f.hint} value={editing.draft[f.key] ?? ""} onChange={(e) => set(f.key, e.target.value)} />
              </div>
            ))}
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={busy || empty}>Save briefing</Button>
              <Button type="button" size="sm" variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
