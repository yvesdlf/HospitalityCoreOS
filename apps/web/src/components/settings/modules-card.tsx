// Settings > Venue: switch hotel housekeeping on or off (HSK-006, 0298).
// Gap Brief Part 2 §1: room housekeeping can be switched off per venue. Off
// hides the section and stops new rooms being given out; the rooms, their
// history and lost property stay. Each change is kept with who, when and why.
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { BedDouble } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusChip } from "@/components/shared/status-chip";
import { useAuthStore } from "@/stores/auth-store";
import { useModuleStore } from "@/stores/module-store";
import { setVenueModule } from "@/data/repository";

export function ModulesCard({ isOwner }: { isOwner: boolean }) {
  const orgId = useAuthStore((s) => s.activeOrg?.id ?? null);
  const on = useModuleStore((s) => s.housekeeping);
  const load = useModuleStore((s) => s.load);
  const [busy, setBusy] = useState(false);
  useEffect(() => { void load(orgId); }, [load, orgId]);
  if (!orgId) return null;

  async function flip() {
    if (!orgId) return;
    const reason = window.prompt(on
      ? "Switch hotel housekeeping off? Rooms and their history are kept. Why?"
      : "Switch hotel housekeeping back on? Why?");
    if (reason === null) return;
    setBusy(true);
    try {
      await setVenueModule(orgId, "HOUSEKEEPING", !on, reason.trim() || null);
      await load(orgId);
      toast.success(on ? "Housekeeping switched off" : "Housekeeping switched on");
    } catch (e) { toast.error("Not changed", { description: e instanceof Error ? e.message : String(e) }); }
    finally { setBusy(false); }
  }

  return (
    <Card>
      <CardHeader><CardTitle className="flex items-center gap-2"><BedDouble className="size-4" aria-hidden="true" />Hotel rooms (housekeeping)</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-muted-foreground">
          For hotels and resorts: the room board, attendants' sheets, inspections and lost property. A restaurant
          without rooms can switch it off. Nothing is deleted, and it can be switched back on.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          {on ? <StatusChip tone="success">On</StatusChip> : <StatusChip tone="neutral">Off</StatusChip>}
          {isOwner
            ? <Button type="button" variant="outline" disabled={busy} onClick={() => void flip()}>{on ? "Switch off" : "Switch on"}</Button>
            : <span className="text-xs text-muted-foreground">Only an owner changes this.</span>}
        </div>
      </CardContent>
    </Card>
  );
}
