// ---------------------------------------------------------------------------
// Costing workbook import (PRD-005, SRF-007, RCP-010)
// ---------------------------------------------------------------------------
// Choose the workbook, read what it would create, then decide: the shape of
// every import here. The preview leads with the comparison that reveals a
// misread file — each dish's cost as the app works it out beside the
// workbook's own figure — and lists every row that will not come in, by sheet
// and row, with the reason. Nothing already in the catalogue is touched.
// ---------------------------------------------------------------------------
import { useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FileSpreadsheet, TriangleAlert } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CurrencyDisplay } from "@/components/shared/currency-display";
import { planCogsWorkbook, type WorkbookPlan } from "@/engine/cogs-workbook";
import { planWorkbookWrites } from "@/engine/cogs-workbook-writes";
import { readCogsWorkbook } from "@/lib/xlsx-grid";
import { DEFAULT_TAX_PERCENT } from "@/lib/constants";
import { venue } from "@/lib/venue";
import { useProductStore } from "@/stores/product-store";
import { useRecipeStore } from "@/stores/recipe-store";
import { useSubRecipeStore } from "@/stores/sub-recipe-store";
import { saveWorkbookWrites } from "@/stores/workbook-import";
import { isSupabaseConfigured } from "@/lib/supabase";
import { ImportHistory } from "./import-history";

const PREVIEW_ROWS = 12;

/*
 * The button sits in the page header's row of actions; the import history and
 * the preview are full-width panels and do not. Rendered in that row, the
 * history pushed "New Product" off the right edge of the screen for any venue
 * that had ever imported a workbook. `panelSlot` is where the page wants them.
 */
export function WorkbookImportDialog({ panelSlot }: { panelSlot?: HTMLElement | null } = {}) {
  const products = useProductStore((s) => s.products);
  const subRecipes = useSubRecipeStore((s) => s.subRecipes);
  const recipes = useRecipeStore((s) => s.recipes);
  const fileInput = useRef<HTMLInputElement>(null);
  const [plan, setPlan] = useState<WorkbookPlan | null>(null);
  const [filename, setFilename] = useState("");
  const [reading, setReading] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [saves, setSaves] = useState(0);

  const writes = useMemo(
    () => (plan ? planWorkbookWrites(plan, { products, subRecipes, recipes }, { currency: venue().currency, taxPercent: DEFAULT_TAX_PERCENT }) : null),
    [plan, products, subRecipes, recipes],
  );
  const dishRows = useMemo(() => {
    if (!plan || !writes) return [];
    return plan.dishes.map((d) => ({
      dish: d,
      saved: writes.recipes.find((r) => r.name === d.name) ?? null,
    }));
  }, [plan, writes]);

  function reset() {
    setPlan(null);
    setFilename("");
    if (fileInput.current) fileInput.current.value = "";
  }

  async function handleFile(file: File) {
    setReading(true);
    try {
      const grids = await readCogsWorkbook(await file.arrayBuffer());
      if (!grids.ingredients && !grids.subRecipes && !grids.plates) {
        toast.error("Not a costing workbook", {
          description: "It has none of the sheets Ingredients List, Food Sub Recipes or Food Cost Per Plate.",
        });
        return;
      }
      setPlan(planCogsWorkbook(grids));
      setFilename(file.name);
    } catch (err) {
      toast.error("Could not read the workbook", { description: err instanceof Error ? err.message : String(err) });
    } finally {
      setReading(false);
    }
  }

  async function apply() {
    if (!writes) return;
    setProgress({ done: 0, total: 0 });
    try {
      const r = await saveWorkbookWrites(writes, (done, total) => setProgress({ done, total }), filename);
      toast.success(`${r.products} products, ${r.subRecipes} preparations and ${r.recipes} dishes created`, {
        description: "Dishes and preparations are NEW, products are PENDING, and every product's allergens are marked to check against the label. Recent imports below can be undone.",
      });
      reset();
    } catch (err) {
      toast.error("Import stopped part-way", {
        description: `${err instanceof Error ? err.message : String(err)}. What was created is kept; importing the same file again picks up where this stopped.`,
      });
    } finally {
      setProgress(null);
      setSaves((n) => n + 1);
    }
  }

  const count = writes ? writes.products.length + writes.subRecipes.length + writes.recipes.length : 0;

  const panels = (
    <>
      {isSupabaseConfigured && !plan && <ImportHistory refreshKey={saves} />}

      {plan && writes && (
        <div className="mt-4 rounded-lg border p-4">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-medium">{filename} — nothing has been created yet</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                {writes.products.length} products · {writes.subRecipes.length} preparations ·{" "}
                {writes.recipes.length} dishes to create · {writes.kept.length} already in the catalogue, left as they are ·{" "}
                {plan.problems.length} {plan.problems.length === 1 ? "row" : "rows"} not imported
              </p>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={reset} disabled={progress !== null}>Cancel</Button>
              <Button size="sm" onClick={() => void apply()} disabled={count === 0 || progress !== null}>
                {progress ? `Saving ${progress.done} of ${progress.total}…` : `Import ${count}`}
              </Button>
            </div>
          </div>

          {(plan.problems.length > 0 || writes.disagreements.length > 0) && (
            <div role="alert" className="mb-3 rounded-md border border-status-warning/40 bg-status-warning-soft p-3">
              <p className="flex items-center gap-2 text-sm font-medium text-status-warning">
                <TriangleAlert className="size-4" aria-hidden="true" />
                {plan.problems.length} {plan.problems.length === 1 ? "row" : "rows"} will not be imported
              </p>
              <ul className="mt-2 space-y-1 text-xs text-foreground/80">
                {plan.problems.slice(0, 10).map((p, i) => (
                  <li key={`${p.sheet}-${p.row}-${i}`}>{p.sheet}{p.row > 0 && <>, row {p.row}</>} · {p.reason}</li>
                ))}
                {plan.problems.length > 10 && <li>… and {plan.problems.length - 10} more</li>}
                {writes.disagreements.map((d) => (
                  <li key={d.name}>{d.name}: the app costs it at {d.app}, the reader at {d.reader}. Check it before relying on either.</li>
                ))}
              </ul>
            </div>
          )}

          <p className="mb-2 text-xs text-muted-foreground">
            Each dish's cost as the app will hold it, beside the workbook's own figure. A difference is the workbook
            disagreeing with its own prices: a total that stops a row short, a cost typed over a formula, an ingredient
            it does not list.
          </p>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Dish</TableHead>
                <TableHead className="text-right">Cost here</TableHead>
                <TableHead className="text-right">Workbook says</TableHead>
                <TableHead className="text-right">Food cost</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {dishRows.slice(0, PREVIEW_ROWS).map(({ dish, saved }) => {
                const differs = dish.statedTotalCost !== null && Math.abs(dish.totalCost.toNumber() - dish.statedTotalCost) > 0.01;
                return (
                  <TableRow key={`${dish.row}-${dish.col}`}>
                    <TableCell>
                      {dish.name}
                      {!saved && <span className="ml-2 text-xs text-muted-foreground">already in the catalogue</span>}
                    </TableCell>
                    <TableCell className="text-right"><CurrencyDisplay value={dish.totalCost.toFixed(2)} cost /></TableCell>
                    <TableCell className={`text-right ${differs ? "font-medium text-status-warning" : ""}`}>
                      {dish.statedTotalCost === null ? "—" : <CurrencyDisplay value={dish.statedTotalCost.toFixed(2)} cost />}
                    </TableCell>
                    <TableCell className="text-right">
                      {dish.foodCostPercent ? `${dish.foodCostPercent.toDecimalPlaces(1).toString()} %` : "—"}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          {dishRows.length > PREVIEW_ROWS && (
            <p className="mt-2 text-xs text-muted-foreground">Showing {PREVIEW_ROWS} of {dishRows.length} dishes.</p>
          )}
        </div>
      )}
    </>
  );

  return (
    <>
      <input
        ref={fileInput}
        type="file"
        accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        className="sr-only"
        aria-label="Costing workbook (xlsx)"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleFile(f);
        }}
      />
      <Button variant="outline" onClick={() => fileInput.current?.click()} disabled={reading}>
        <FileSpreadsheet className="mr-1 size-4" aria-hidden="true" />
        {reading ? "Reading…" : "Import workbook"}
      </Button>
      {panelSlot ? createPortal(panels, panelSlot) : panels}
    </>
  );
}
