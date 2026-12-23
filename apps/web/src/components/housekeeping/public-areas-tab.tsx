// Housekeeping > Public areas (HSK-008, 0301). The lobby, pool, gym and
// restrooms are cleaned on a schedule. The database raises each day's tasks
// every hour; this tab sets the schedule, shows today's tasks and assigns them.
// Kitchen cleaning is the HACCP cleaning schedule, not this.
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusChip } from "@/components/shared/status-chip";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Sparkles } from "lucide-react";
import { useOrgId } from "@/hooks/use-org-id";
import { venueToday } from "@/lib/today";
import {
  fetchLocations, fetchPublicAreaSchedules, fetchPublicAreaTasksToday, savePublicAreaSchedule,
  raisePublicAreaTasks, assignHousekeepingTask,
  type LocationRow, type PublicAreaSchedule, type PublicAreaTask,
} from "@/data/repository";

export function PublicAreasTab({ people }: { people: { id: string; name: string }[] }) {
  const orgId = useOrgId();
  const org = orgId ? { id: orgId } : null;
  const [areas, setAreas] = useState<LocationRow[]>([]);
  const [plans, setPlans] = useState<PublicAreaSchedule[]>([]);
  const [tasks, setTasks] = useState<PublicAreaTask[]>([]);

  async function load() {
    try {
      const [l, p, t] = await Promise.all([fetchLocations(), fetchPublicAreaSchedules(), fetchPublicAreaTasksToday(venueToday())]);
      setAreas(l.filter((x) => x.kind === "PUBLIC_AREA" && x.active)); setPlans(p); setTasks(t);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not load public areas"); }
  }
  useEffect(() => { void load(); }, []);

  if (areas.length === 0) {
    return (
      <EmptyState icon={Sparkles} title="No public areas">
        Add the lobby, pool, gym and restrooms as places of kind "public area" in Settings, then say here how
        often each is cleaned. The day's cleaning jobs are then made automatically.
      </EmptyState>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button size="sm" variant="outline" disabled={!org} onClick={async () => {
          try { const n = await raisePublicAreaTasks(org!.id); toast.success(n ? `${n} cleaning jobs added for today` : "Today's jobs were already there"); await load(); }
          catch (e) { toast.error(e instanceof Error ? e.message : "Refused"); }
        }}>Make today's jobs now</Button>
      </div>
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader><TableRow>
            <TableHead>Area</TableHead><TableHead>Every … days</TableHead><TableHead>Times that day</TableHead>
            <TableHead>Minutes each</TableHead><TableHead>On</TableHead><TableHead /><TableHead>Today</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {areas.map((a) => (
              <AreaRow key={a.id} area={a} plan={plans.find((p) => p.locationId === a.id) ?? null}
                tasks={tasks.filter((t) => t.locationId === a.id)} people={people} onChanged={load} />
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function AreaRow({ area, plan, tasks, people, onChanged }: {
  area: LocationRow; plan: PublicAreaSchedule | null; tasks: PublicAreaTask[];
  people: { id: string; name: string }[]; onChanged: () => Promise<void>;
}) {
  const [every, setEvery] = useState(String(plan?.everyDays ?? 1));
  const [times, setTimes] = useState(String(plan?.timesPerDay ?? 1));
  const [mins, setMins] = useState(String(plan?.standardMinutes ?? 20));
  const [on, setOn] = useState(plan?.active ?? true);
  const [saving, setSaving] = useState(false);
  const num = (s: string) => Number.parseInt(s, 10);
  return (
    <TableRow>
      <TableCell className="text-sm font-medium">{area.name}</TableCell>
      <TableCell><Input aria-label={`${area.name}: every how many days`} type="number" min={1} max={31} className="h-8 w-16" value={every} onChange={(e) => setEvery(e.target.value)} /></TableCell>
      <TableCell><Input aria-label={`${area.name}: times that day`} type="number" min={1} max={24} className="h-8 w-16" value={times} onChange={(e) => setTimes(e.target.value)} /></TableCell>
      <TableCell><Input aria-label={`${area.name}: minutes each`} type="number" min={1} max={480} className="h-8 w-20" value={mins} onChange={(e) => setMins(e.target.value)} /></TableCell>
      <TableCell><input type="checkbox" aria-label={`${area.name}: scheduled`} checked={on} onChange={(e) => setOn(e.target.checked)} /></TableCell>
      <TableCell>
        <Button size="sm" variant="outline" disabled={saving} onClick={async () => {
          setSaving(true);
          try {
            await savePublicAreaSchedule({ locationId: area.id, everyDays: num(every), timesPerDay: num(times), standardMinutes: num(mins), active: on });
            toast.success(`${area.name}: schedule saved`); await onChanged();
          } catch (e) { toast.error(e instanceof Error ? e.message : "Refused"); } finally { setSaving(false); }
        }}>{plan ? "Save" : "Schedule"}</Button>
      </TableCell>
      <TableCell className="space-y-1">
        {tasks.length === 0 ? <span className="text-xs text-muted-foreground">—</span> : tasks.map((t) => (
          <div key={t.id} className="flex items-center gap-2 text-xs">
            <StatusChip tone={t.status === "DONE" || t.status === "INSPECTED" ? "success" : "neutral"}>{t.status.toLowerCase().replace("_", " ")}</StatusChip>
            <select aria-label={`Who cleans ${area.name}${t.note ? `, ${t.note}` : ""}`} className="h-7 rounded border bg-background px-1"
              value={t.assignedTo ?? ""} disabled={t.status !== "PENDING"}
              onChange={async (e) => {
                try { await assignHousekeepingTask(t.id, e.target.value || null); await onChanged(); }
                catch (err) { toast.error(err instanceof Error ? err.message : "Refused"); }
              }}>
              <option value="">Not assigned</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
        ))}
      </TableCell>
    </TableRow>
  );
}
