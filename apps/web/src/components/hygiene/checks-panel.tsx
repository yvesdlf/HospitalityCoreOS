// ---------------------------------------------------------------------------
// Today's checks, and what was missed this week (HAC-002, 0191)
// ---------------------------------------------------------------------------
// "Days since a sheet was last done" (the list below this panel) cannot see
// a morning check done every day and an evening one never done. The tasks
// can, and a missed one stays here for a week and in the record for good.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PermissionGate } from "@/components/shared/permission-gate";
import { fetchHaccpTasks, type HaccpTask } from "@/data/haccp-tasks";
import type { HaccpForm } from "@/data/repository";
import { venueToday } from "@/lib/today";

function dueText(t: HaccpTask): string {
  const at = new Date(t.dueAt);
  return at.toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" });
}

export function ChecksPanel({ forms, reloadKey, onFill }: {
  forms: HaccpForm[]; reloadKey: number;
  onFill: (form: HaccpForm, coversDate: string, shift: string | null) => void;
}) {
  const [tasks, setTasks] = useState<HaccpTask[] | null>(null);
  const today = venueToday();
  const load = useCallback(() => {
    fetchHaccpTasks(today).then(setTasks)
      .catch((err) => { setTasks(null); toast.error("Could not load today's checks", { description: String(err) }); });
  }, [today]);
  useEffect(load, [load, reloadKey]);
  if (!tasks) return null;

  const byId = new Map(forms.map((f) => [f.id, f]));
  const open = tasks.filter((t) => t.status !== "DONE");
  const missed = open.filter((t) => t.status === "MISSED");
  const due = open.filter((t) => t.status === "DUE" && t.coversDate <= today && t.periodEnd > today);
  const done = tasks.filter((t) => t.status === "DONE" && t.coversDate <= today && t.periodEnd > today);

  const row = (t: HaccpTask) => {
    const form = byId.get(t.formId);
    return (
      <li key={t.id} data-testid={`check-${t.status.toLowerCase()}`}
        className="flex flex-wrap items-center justify-between gap-2 py-1.5">
        <span>
          <span className="font-mono text-xs">{form?.code}</span>{" "}
          <span className="font-medium">{form?.title ?? "A sheet"}</span>
          {t.shiftName && <span className="text-muted-foreground"> · {t.shiftName}</span>}
          <span className={`ml-2 text-xs ${t.status === "MISSED" ? "text-status-danger" : "text-muted-foreground"}`}>
            {t.status === "MISSED" ? `missed, was due ${dueText(t)}` : `due by ${dueText(t)}`}
          </span>
        </span>
        {form && (
          <PermissionGate>
            <Button size="sm" variant="ghost" onClick={() => onFill(form, t.coversDate, t.shiftName)}>
              {t.status === "MISSED" ? "Record late" : "Fill in"}
            </Button>
          </PermissionGate>
        )}
      </li>
    );
  };

  return (
    <div className="mb-6 space-y-4" data-testid="checks-panel">
      <div className="rounded-lg border p-4">
        <h2 className="text-sm font-medium">
          Today's checks <span className="font-normal text-muted-foreground">({done.length} of {done.length + due.length} done)</span>
        </h2>
        {due.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">Nothing left to do today.</p>
        ) : (
          <ul className="mt-2 divide-y text-sm">{due.map(row)}</ul>
        )}
      </div>
      {missed.length > 0 && (
        <div className="rounded-lg border border-status-danger/40 bg-status-danger-soft p-4">
          <h2 className="text-sm font-medium text-status-danger">Missed in the last week ({missed.length})</h2>
          <p className="mt-1 text-xs text-foreground/80">
            A missed check stays on the record. Recording it late is allowed and shows as late.
          </p>
          <ul className="mt-2 divide-y text-sm">{missed.map(row)}</ul>
        </div>
      )}
    </div>
  );
}
