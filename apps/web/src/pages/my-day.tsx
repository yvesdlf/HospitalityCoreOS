// ---------------------------------------------------------------------------
// NOT-004: My day
// ---------------------------------------------------------------------------
// The signed-in person's own work for today in one list: their checklist,
// the cleaning and repairs assigned to them, and, where they can read those
// sections, the food safety checks for their outlet and the day's prep.
// What is late is at the top. Each line goes to the screen where it is done.
// ---------------------------------------------------------------------------

import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarCheck, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { fetchMyDay } from "@/data/my-day";
import { KIND_LABEL, KIND_PATH, isLate, orderMyDay, type MyDayItem } from "@/engine/my-day";
import { useAuthStore } from "@/stores/auth-store";
import { useToday } from "@/lib/today";

const STATE_LABEL: Record<string, string> = {
  OVERDUE: "Overdue", MISSED: "Missed", REJECTED: "Sent back", DUE: "Due", OPEN: "To do",
  PENDING: "To do", IN_PROGRESS: "Started", ASSIGNED: "Assigned", ON_HOLD: "On hold", DONE: "Done",
};

export function MyDayPage() {
  const orgId = useAuthStore((s) => s.activeOrg?.id ?? null);
  const today = useToday();
  const [items, setItems] = useState<MyDayItem[] | null>(null);

  useEffect(() => {
    if (!orgId) return;
    let live = true;
    fetchMyDay(orgId, today).then((r) => live && setItems(orderMyDay(r)))
      .catch((e) => { toast.error((e as Error).message); setItems([]); });
    return () => { live = false; };
  }, [orgId, today]);

  const late = items?.filter(isLate).length ?? 0;

  return (
    <div>
      <PageHeader title="My day" description="Your own work for today: your checklist, what is assigned to you, and the checks and prep for where you work." />
      {items === null ? (
        <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden="true" /> Reading your day…</div>
      ) : items.length === 0 ? (
        <EmptyState icon={CalendarCheck} title="Nothing for you today">
          Nothing is assigned to you, and there are no checks or prep due that you can see.
        </EmptyState>
      ) : (
        <>
          {late > 0 && <p role="status" className="mb-3 text-sm font-medium text-status-danger">{late} already late</p>}
          <ul className="divide-y rounded-lg border">
            {items.map((i) => {
              const path = KIND_PATH[i.kind];
              return (
                <li key={`${i.kind}-${i.ref}`} data-testid="my-day-item" className="flex flex-wrap items-center justify-between gap-3 p-3">
                  <div className="min-w-0">
                    <div className="text-xs text-muted-foreground">{KIND_LABEL[i.kind]}</div>
                    <div className="font-medium">
                      {path ? <Link to={path} className="underline-offset-2 hover:underline">{i.title}</Link> : i.title}
                    </div>
                    {i.detail && <div className="text-sm text-muted-foreground">{i.detail}</div>}
                  </div>
                  <div className="flex items-center gap-2 text-sm">
                    {i.dueAt && i.kind !== "TASK" && (
                      <span className="tabular-nums text-muted-foreground">
                        by {new Date(i.dueAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}
                      </span>
                    )}
                    <Badge variant={isLate(i) ? "destructive" : "outline"}>{STATE_LABEL[i.state] ?? i.state}</Badge>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
