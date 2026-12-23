// Settings > Venue: files held past their retention (0305). Anyone who can
// see the records sees the holds; only an owner releases one, saying why,
// because releasing is what lets evidence be deleted.
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Archive } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fetchRecordHolds, releaseRecordHold, type RecordHold } from "@/data/repository";

const WHAT: Record<string, string> = {
  WORK_ORDER: "Work order", HACCP_RECORD: "HACCP record", STOCK_MOVEMENT: "Stock movement", REQUEST: "Request",
  GOODS_RECEIPT: "Delivery", CHECKLIST_RUN: "Checklist", INCIDENT: "Incident", LOST_PROPERTY: "Lost property",
};

export function HoldsCard({ isOwner }: { isOwner: boolean }) {
  const [holds, setHolds] = useState<RecordHold[] | null>(null);
  async function load() { try { setHolds(await fetchRecordHolds()); } catch { setHolds([]); } }
  useEffect(() => { void load(); }, []);
  if (holds === null) return null;
  const open = holds.filter((h) => !h.releasedAt);
  return (
    <Card>
      <CardHeader><CardTitle className="flex items-center gap-2"><Archive className="size-4" aria-hidden="true" />Photographs kept past their retention</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-muted-foreground">
          Photographs are deleted when their retention runs out. A record under a complaint, claim or investigation can be
          held from its photographs, and its files then stay until an owner releases the hold.
        </p>
        {open.length === 0 ? <p className="text-muted-foreground">Nothing is held.</p> : (
          <ul className="space-y-2">
            {open.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-2">
                <span>
                  <span className="font-medium">{WHAT[h.parentType] ?? h.parentType}</span>: {h.reason}
                  <span className="block text-xs text-muted-foreground">{h.placedByEmail ?? "unknown"}, {h.placedAt.slice(0, 10)}</span>
                </span>
                {isOwner && (
                  <Button size="sm" variant="outline" onClick={async () => {
                    const why = window.prompt("Why can the hold end? For example, the claim is settled.");
                    if (!why?.trim()) return;
                    try { await releaseRecordHold(h.id, why.trim()); toast.success("Released. Files past their retention go at the next nightly sweep."); await load(); }
                    catch (e) { toast.error(e instanceof Error ? e.message : "Refused"); }
                  }}>Release</Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {holds.length > open.length && (
          <p className="text-xs text-muted-foreground">{holds.length - open.length} released hold{holds.length - open.length === 1 ? "" : "s"} kept on record.</p>
        )}
      </CardContent>
    </Card>
  );
}
