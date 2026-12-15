// ---------------------------------------------------------------------------
// The week ahead: which day to make each batch (PRO-003)
// ---------------------------------------------------------------------------
// From the production plans already saved for the coming days, worked out by
// the same planner as the prep list, then scheduled against each
// preparation's shelf life by engine/batch-schedule.ts. Nothing is saved: a
// schedule is a reading of the plans, and the plans are what people edit.
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useState } from "react";
import { CalendarDays, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EmptyState } from "@/components/shared/empty-state";
import { planProduction } from "@/engine/production";
import { addDays, scheduleBatches, type PrepToSchedule } from "@/engine/batch-schedule";
import { ensureProductionPlan, fetchProductionPlans, type ProductionPlanRow } from "@/data/operations";
import { Button } from "@/components/ui/button";
import { PermissionGate } from "@/components/shared/permission-gate";
import { fetchVenueParameters } from "@/data/administration";
import { useProductStore } from "@/stores/product-store";
import { useRecipeStore } from "@/stores/recipe-store";
import { useSubRecipeStore } from "@/stores/sub-recipe-store";
import { useToday } from "@/lib/today";

const HOURS_KEY = "hcos.week-ahead.hours";
const DAYS = 7;

/** `covers` is what is entered on the page now; it can be saved as a later day's plan. */
export function WeekAhead({ covers: entered }: { covers: { recipeId: string; covers: number }[] }) {
  const products = useProductStore((s) => s.products);
  const recipes = useRecipeStore((s) => s.recipes);
  const subRecipes = useSubRecipeStore((s) => s.subRecipes);
  const today = useToday();
  const [plans, setPlans] = useState<ProductionPlanRow[] | null>(null);
  // 0210's default when the venue has not set one; the label uses the same.
  const [defaultLife, setDefaultLife] = useState(3);
  const [hours, setHours] = useState(() => localStorage.getItem(HOURS_KEY) ?? "8");
  const [saveFor, setSaveFor] = useState("");

  const loadPlans = () => fetchProductionPlans(120).then(setPlans).catch((err) =>
    toast.error("Could not read the plans", { description: err instanceof Error ? err.message : String(err) }));

  useEffect(() => {
    void loadPlans();
    fetchVenueParameters()
      .then((ps) => { const p = ps.find((x) => x.code === "PREP_USE_BY_DAYS"); if (p && p.value > 0) setDefaultLife(p.value); })
      .catch(() => { /* Administration is not everybody's; the default stands, and says so. */ });
  }, []);

  const dates = useMemo(() => Array.from({ length: DAYS }, (_, i) => addDays(today, i)), [today]);

  const schedule = useMemo(() => {
    if (!plans) return null;
    const needs = new Map<string, PrepToSchedule>();
    let planned = 0;
    for (const date of dates) {
      // Lunch and dinner are separate plans on the same day; the kitchen
      // makes for the day.
      const covers = new Map<string, number>();
      for (const p of plans.filter((x) => x.plannedFor === date)) {
        for (const c of p.covers) covers.set(c.recipeId, (covers.get(c.recipeId) ?? 0) + c.covers);
      }
      if (covers.size === 0) continue;
      planned++;
      const plan = planProduction([...covers].map(([recipeId, n]) => ({ recipeId, covers: n })), { products, subRecipes, recipes });
      for (const task of plan.prep) {
        const s = task.subRecipe;
        const entry = needs.get(s.id) ?? {
          id: s.id, name: s.name, unit: task.unit, batchYield: task.batchYield,
          shelfLifeDays: s.shelfLifeDays ?? null,
          // A preparation's prep time is for one batch, as its method is written.
          minutesPerBatch: s.preparation?.prepMinutes ?? null,
          needs: [],
        };
        entry.needs.push({ date, qty: task.quantityNeeded });
        needs.set(s.id, entry);
      }
    }
    const h = Number(hours);
    return {
      planned,
      result: scheduleBatches(dates, [...needs.values()], {
        defaultShelfLifeDays: defaultLife,
        minutesPerDay: Number.isFinite(h) && h > 0 ? h * 60 : null,
      }),
    };
  }, [plans, dates, products, subRecipes, recipes, hours, defaultLife]);

  const saver = (
    <PermissionGate>
      <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => {
        e.preventDefault();
        void ensureProductionPlan({ plannedFor: saveFor, service: null, covers: entered })
          .then(() => { toast.success(`Saved as the plan for ${saveFor}`); return loadPlans(); })
          .catch((err) => toast.error("Could not save the plan", { description: err instanceof Error ? err.message : String(err) }));
      }}>
        <div className="space-y-1">
          <Label htmlFor="wa-save-date">Save the covers entered above as the plan for</Label>
          <Input id="wa-save-date" type="date" className="w-44" min={today} value={saveFor} onChange={(e) => setSaveFor(e.target.value)} />
        </div>
        <Button type="submit" variant="outline" disabled={!saveFor || entered.length === 0}>Save plan</Button>
      </form>
    </PermissionGate>
  );

  if (!schedule) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (schedule.planned === 0) {
    return (
      <div className="space-y-4">{saver}<EmptyState icon={CalendarDays} title="No plans for the coming days">
        Enter the covers for a day, save them as that day's plan, and the batches are scheduled here
        against how long each preparation keeps.
      </EmptyState></div>
    );
  }

  const { result } = schedule;
  return (
    <div className="space-y-4">
      {saver}
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="wa-hours">Prep hours a day</Label>
          <Input id="wa-hours" className="w-24" inputMode="decimal" value={hours}
            onChange={(e) => { setHours(e.target.value); localStorage.setItem(HOURS_KEY, e.target.value); }} />
        </div>
        <p className="text-sm text-muted-foreground">
          Each batch is made once for as many days as it keeps, by the same use-by as its label.
          {schedule.planned < DAYS && ` ${DAYS - schedule.planned} of the next ${DAYS} days have no plan yet.`}
        </p>
      </div>

      {result.warnings.length > 0 && (
        <ul className="space-y-1 rounded-lg border border-status-warning bg-status-warning-soft p-3 text-sm" data-testid="schedule-warnings">
          {result.warnings.map((w, i) => (
            <li key={i} className="flex gap-2" data-kind={w.kind}>
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{w.text}
            </li>
          ))}
        </ul>
      )}

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {result.days.map((d) => (
          <section key={d.date} className="rounded-lg border p-3" data-testid="schedule-day" data-date={d.date}>
            <h3 className="flex justify-between text-sm font-semibold">
              <span>{new Date(`${d.date}T12:00:00Z`).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" })}</span>
              <span className="tabular-nums text-muted-foreground">{Math.round(d.minutes)} min{d.untimed ? "+" : ""}</span>
            </h3>
            {d.batches.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">Nothing to make.</p>
            ) : (
              <ul className="mt-2 space-y-1 text-sm">
                {d.batches.map((b) => (
                  <li key={b.prepId} data-testid="scheduled-batch">
                    <span className="font-medium">{b.name}</span>: {b.batches} × batch ({b.qty} {b.unit}), use by {b.useBy}
                    <span className="block text-xs text-muted-foreground">
                      for {b.covers.length === 1 ? "this day" : `${b.covers.length} days, to ${b.covers[b.covers.length - 1]}`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
