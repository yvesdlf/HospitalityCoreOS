// ---------------------------------------------------------------------------
// Events in the area, on the daily log (LOG-005)
// ---------------------------------------------------------------------------
// The same rows as the sales forecast's known events (0107), not a copy:
// a wedding added here moves Saturday's forecast, and one added on the Sales
// page shows here. They are the venue's, not the log's, so a submitted log
// does not lock them. The week ahead is shown because that is what the person
// closing tonight can still warn tomorrow's team about.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  addKnownEvent, fetchKnownEventsBetween, removeKnownEvent, updateKnownEvent, type KnownEvent,
} from "@/data/forecast";
import { eventEffect } from "@/engine/daily-log";
import { addDays } from "@/lib/today";

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

interface Draft { onDate: string; name: string; effect: "none" | "extra" | "override"; covers: string; note: string }

const toDraft = (e: KnownEvent): Draft => ({
  onDate: e.onDate, name: e.name, note: e.note ?? "",
  effect: e.coversOverride !== null ? "override" : e.coversExtra !== null ? "extra" : "none",
  covers: String(e.coversOverride ?? e.coversExtra ?? ""),
});

function fromDraft(d: Draft) {
  const n = d.covers.trim() === "" ? null : Number(d.covers);
  return {
    onDate: d.onDate, name: d.name.trim(), note: d.note.trim() || null,
    coversOverride: d.effect === "override" ? n : null,
    coversExtra: d.effect === "extra" ? n : null,
  };
}

function EventForm({ draft, setDraft, onSubmit, submitLabel, onCancel }: {
  draft: Draft; setDraft: (d: Draft) => void; onSubmit: () => void; submitLabel: string; onCancel?: () => void;
}) {
  return (
    <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>
      <Input aria-label="Event date" type="date" className="h-9 w-40" value={draft.onDate} onChange={(e) => setDraft({ ...draft, onDate: e.target.value })} />
      <Input aria-label="Event" placeholder="Wedding at the town hall" className="h-9 w-56" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
      <select aria-label="Effect on the forecast" className="h-9 rounded-md border bg-background px-2 text-sm" value={draft.effect}
        onChange={(e) => setDraft({ ...draft, effect: e.target.value as Draft["effect"] })}>
        <option value="none">No change to the forecast</option>
        <option value="extra">Extra covers</option>
        <option value="override">Set the covers</option>
      </select>
      {draft.effect !== "none" && (
        <Input aria-label="Covers" type="number" className="h-9 w-24" value={draft.covers} onChange={(e) => setDraft({ ...draft, covers: e.target.value })} />
      )}
      <Input aria-label="Event note" placeholder="Note" className="h-9 w-48" value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} />
      <Button type="submit" size="sm" disabled={!draft.name.trim() || !draft.onDate || (draft.effect !== "none" && draft.covers.trim() === "")}>
        {submitLabel}
      </Button>
      {onCancel && <Button type="button" size="sm" variant="ghost" onClick={onCancel}>Cancel</Button>}
    </form>
  );
}

export function EventsCard({ onDate, canWrite }: { onDate: string; canWrite: boolean }) {
  const until = addDays(onDate, 7);
  const [events, setEvents] = useState<KnownEvent[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [edit, setEdit] = useState<Draft | null>(null);
  const blank: Draft = { onDate, name: "", effect: "none", covers: "", note: "" };
  const [draft, setDraft] = useState<Draft>(blank);

  const load = useCallback(async () => {
    try { setEvents(await fetchKnownEventsBetween(onDate, until)); } catch { setEvents([]); }
  }, [onDate, until]);
  useEffect(() => { void load(); setDraft((d) => ({ ...d, onDate })); }, [load, onDate]);

  async function act(what: string, fn: () => Promise<unknown>): Promise<boolean> {
    try { await fn(); await load(); return true; } catch (err) { toast.error(what, { description: errorText(err) }); return false; }
  }

  return (
    <Card>
      <CardHeader><CardTitle className="text-base">Events in the area, this day and the week ahead</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        {events.length === 0 && <p className="text-muted-foreground">No events recorded for these days.</p>}
        <ul className="space-y-2" aria-label="Events">
          {events.map((e) => (
            <li key={e.id} className="rounded-md border p-2">
              {editing === e.id && edit ? (
                <EventForm draft={edit} setDraft={setEdit} submitLabel="Save"
                  onCancel={() => setEditing(null)}
                  onSubmit={() => void act("The event was not saved", () => updateKnownEvent(e.id, fromDraft(edit))).then((ok) => ok && setEditing(null))} />
              ) : (
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 font-medium">
                      <CalendarDays className="size-3.5 text-muted-foreground" aria-hidden="true" />
                      {new Date(`${e.onDate}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}: {e.name}
                    </div>
                    <div className="text-xs text-muted-foreground">{eventEffect(e)}{e.note ? ` · ${e.note}` : ""}</div>
                  </div>
                  {canWrite && (
                    <div className="flex gap-1">
                      <Button size="icon" variant="ghost" aria-label={`Edit ${e.name}`} onClick={() => { setEditing(e.id); setEdit(toDraft(e)); }}>
                        <Pencil className="size-4" />
                      </Button>
                      <Button size="icon" variant="ghost" aria-label={`Remove ${e.name}`}
                        onClick={() => void act("The event was not removed", () => removeKnownEvent(e.id))}>
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
        {canWrite && (
          <div className="border-t pt-3">
            <EventForm draft={draft} setDraft={setDraft} submitLabel="Add event"
              onSubmit={() => void act("The event was not added", () => addKnownEvent({ unitId: null, ...fromDraft(draft) }))
                .then((ok) => ok && setDraft(blank))} />
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          Shared with the <Link to="/sales" className="underline-offset-2 hover:underline">sales forecast</Link>: an event changed here changes its estimate.
        </p>
      </CardContent>
    </Card>
  );
}
