// ---------------------------------------------------------------------------
// Station — the prep list on a tablet, ticked off as it is made (PRO-002)
// ---------------------------------------------------------------------------
// The day's prep list as Production sent it, one big row per preparation,
// deepest first (a stock goes on before the sauce made from it), filtered to
// one station by the preparation's category.
//
// A tick works without a connection: it is kept on the tablet first and sent
// from there (ADR 0001). If another tablet ticked the same line the other way
// meanwhile, both are shown and a person says which is right.
//
// A tick says "done", not "made 2 batches from lot 14". Recording a batch,
// with what it used, stays on Production, because that is where the stock and
// the variance come from (0229 says why the two are kept apart).
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, Circle, CloudOff } from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { planProduction } from "@/engine/production";
import { fetchProductionPlans } from "@/data/operations";
import { fetchPrepTicks, tickLineId, type PrepTick } from "@/data/prep-ticks";
import { kvGet, kvSet } from "@/lib/offline/kv";
import { useAuthStore } from "@/stores/auth-store";
import { useCanWriteSection } from "@/stores/access-store";
import { useProductStore } from "@/stores/product-store";
import { useRecipeStore } from "@/stores/recipe-store";
import { useSubRecipeStore } from "@/stores/sub-recipe-store";
import { usePrepTickQueue } from "@/stores/count-queue-store";

interface StationLine {
  subRecipeId: string;
  name: string;
  station: string;
  batches: number;
  quantity: number;
  unit: string;
  depth: number;
}

interface StationSheet {
  planId: string;
  plannedFor: string;
  sentBy: string | null;
  lines: StationLine[];
  ticks: PrepTick[];
  at: string;
}

const today = () => new Date().toLocaleDateString("en-CA");
const sheetKey = (owner: string) => `station-sheet.${owner}.today`;

export function StationPage() {
  const canWrite = useCanWriteSection("PRODUCTION");
  const orgId = useAuthStore((s) => s.activeOrg?.id ?? null);
  const userId = useAuthStore((s) => s.session?.user?.id ?? null);
  const owner = orgId && userId ? `${orgId}.${userId}` : null;
  const products = useProductStore((s) => s.products);
  const recipes = useRecipeStore((s) => s.recipes);
  const subRecipes = useSubRecipeStore((s) => s.subRecipes);
  const q = usePrepTickQueue();

  const [sheet, setSheet] = useState<StationSheet | null>(null);
  const [fromDevice, setFromDevice] = useState(false);
  const [loading, setLoading] = useState(true);
  const [station, setStation] = useState<string>("All");

  useEffect(() => {
    if (orgId && userId) void usePrepTickQueue.getState().load(orgId, userId);
  }, [orgId, userId]);

  const load = useCallback(async () => {
    try {
      // The latest sheet saved today. Production reuses an identical earlier
      // sheet rather than saving a copy, so going back to an earlier set of
      // covers shows the newer sheet here until it is sent again: a gap.
      const plan = (await fetchProductionPlans(20))
        .filter((p) => p.plannedFor === today())
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      if (!plan) { setSheet(null); setFromDevice(false); return; }
      const built = planProduction(plan.covers, { products, subRecipes, recipes }, new Map());
      const lines: StationLine[] = built.prep.map((t) => ({
        subRecipeId: t.subRecipe.id, name: t.subRecipe.name, station: t.subRecipe.category || "Other",
        batches: t.batches, quantity: t.quantityMade, unit: t.unit, depth: t.depth,
      }));
      const next: StationSheet = {
        planId: plan.id, plannedFor: plan.plannedFor, sentBy: plan.createdByEmail,
        lines, ticks: await fetchPrepTicks(plan.id), at: new Date().toISOString(),
      };
      setSheet(next);
      setFromDevice(false);
      if (owner && lines.length > 0) void kvSet(sheetKey(owner), next).catch(() => undefined);
    } catch (err) {
      const kept = owner ? await kvGet<StationSheet>(sheetKey(owner)).catch(() => undefined) : undefined;
      if (kept && kept.plannedFor === today()) {
        setSheet(kept);
        setFromDevice(true);
      } else {
        toast.error("Could not load today's prep list", { description: err instanceof Error ? err.message : String(err) });
      }
    } finally {
      setLoading(false);
    }
  }, [owner, products, recipes, subRecipes]);

  useEffect(() => { if (subRecipes.length > 0 || recipes.length > 0) void load(); }, [load, subRecipes.length, recipes.length]);
  useEffect(() => { if (q.settledAt) void load(); }, [q.settledAt, load]);

  const stations = useMemo(() => ["All", ...new Set((sheet?.lines ?? []).map((l) => l.station))], [sheet]);
  const shown = useMemo(
    () => (sheet?.lines ?? [])
      .filter((l) => station === "All" || l.station === station)
      .sort((a, b) => b.depth - a.depth || a.name.localeCompare(b.name)),
    [sheet, station],
  );

  const stateOf = (l: StationLine) => {
    const id = tickLineId(sheet!.planId, l.subRecipeId);
    const pending = q.pending.find((p) => p.lineId === id);
    const tick = sheet!.ticks.find((t) => t.subRecipeId === l.subRecipeId);
    return {
      id,
      done: pending ? pending.qty === 1 : Boolean(tick?.done),
      pending: Boolean(pending),
      version: q.versions[id] ?? tick?.version ?? 0,
      by: tick?.done ? tick.tickedBy : null,
    };
  };
  const nameOf = (lineId: string) => sheet?.lines.find((l) => lineId.endsWith(`|${l.subRecipeId}`))?.name ?? "A preparation";
  const doneCount = shown.filter((l) => stateOf(l).done).length;

  return (
    <div>
      <PageHeader
        title="Station"
        description="Today's prep list, ticked off as it is made. Works without a connection once it is open."
      />

      {loading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : !sheet ? (
        <EmptyState icon={Circle} title="No prep list for today">
          Production has not sent one yet. On Production, enter the expected
          covers and press <strong>Send to stations</strong>.
        </EmptyState>
      ) : (
        <div className="space-y-4">
          {fromDevice && (
            <p className="flex items-start gap-2 rounded-lg border border-status-warning bg-status-warning-soft p-3 text-sm" data-testid="from-device">
              <CloudOff className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              No connection. This is today's list as this tablet last saw it. Ticks are kept here and sent when the connection comes back.
            </p>
          )}
          {q.pending.length > 0 && (
            <p className="flex items-center gap-2 rounded-lg border p-3 text-sm" data-testid="pending-ticks">
              <CloudOff className="size-4 shrink-0" aria-hidden="true" />
              <span className="flex-1">
                {q.pending.length === 1 ? "1 tick is" : `${q.pending.length} ticks are`} on this tablet and not sent yet.
              </span>
              <Button size="sm" variant="outline" disabled={q.sending} onClick={() => void q.send()}>Send now</Button>
            </p>
          )}
          {q.conflicts.map((c) => (
            <div key={c.lineId} role="alert" className="rounded-lg border border-status-warning bg-status-warning-soft p-3 text-sm" data-testid="tick-conflict">
              <p>
                <strong>{nameOf(c.lineId)}</strong> was marked{" "}
                <strong>{c.theirs === 1 ? "done" : "not done"}</strong> by {c.theirsBy ?? "another tablet"} while
                this tablet had it <strong>{c.mine === 1 ? "done" : "not done"}</strong>. Which is right?
              </p>
              <div className="mt-2 flex gap-2">
                <Button size="sm" onClick={() => void q.useMine(c)}>{c.mine === 1 ? "It is done" : "It is not done"}</Button>
                <Button size="sm" variant="outline" onClick={() => void q.keepTheirs(c)}>{c.theirs === 1 ? "Keep it done" : "Keep it not done"}</Button>
              </div>
            </div>
          ))}
          {q.refusals.map((r) => (
            <div key={r.lineId} role="alert" className="rounded-lg border border-status-danger bg-status-danger-soft p-3 text-sm">
              <p>The tick for <strong>{nameOf(r.lineId)}</strong> was not saved: {r.reason}.</p>
              <Button size="sm" variant="outline" className="mt-2" onClick={() => void q.dismissRefusal(r)}>Understood</Button>
            </div>
          ))}

          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Station">
            {stations.map((s) => (
              <Button key={s} size="sm" variant={s === station ? "default" : "outline"} aria-pressed={s === station} onClick={() => setStation(s)}>
                {s}
              </Button>
            ))}
            <span className="ml-auto text-sm text-muted-foreground" data-testid="station-progress">
              {doneCount} of {shown.length} done
            </span>
          </div>

          <ul className="space-y-2">
            {shown.map((l) => {
              const st = stateOf(l);
              return (
                <li key={l.subRecipeId}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={st.done}
                    disabled={!canWrite}
                    data-testid="prep-line"
                    onClick={() => void q.record(st.id, st.done ? 0 : 1, st.version)}
                    className={`flex w-full items-center gap-4 rounded-xl border p-4 text-left text-lg transition-colors ${
                      st.done ? "border-status-success bg-status-success-soft" : "hover:bg-accent/50"
                    }`}
                  >
                    {st.done
                      ? <CheckCircle2 className="size-8 shrink-0 text-status-success" aria-hidden="true" />
                      : <Circle className="size-8 shrink-0 text-muted-foreground" aria-hidden="true" />}
                    <span className="flex-1">
                      <span className="block font-medium">{l.name}</span>
                      <span className="block text-sm text-muted-foreground">
                        {l.batches} {l.batches === 1 ? "batch" : "batches"} · {l.quantity.toLocaleString(undefined, { maximumFractionDigits: 3 })} {l.unit} · {l.station}
                        {st.by && !st.pending ? ` · done by ${st.by}` : ""}
                      </span>
                    </span>
                    {st.pending && (
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" data-testid="not-sent">
                        <CloudOff className="size-3.5" aria-hidden="true" /> not sent yet
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
          {!canWrite && (
            <p className="text-sm text-muted-foreground">You can read this list; ticking lines needs edit access to Production.</p>
          )}
        </div>
      )}
    </div>
  );
}
