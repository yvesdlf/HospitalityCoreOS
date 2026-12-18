// ---------------------------------------------------------------------------
// Supplier price list import
// ---------------------------------------------------------------------------
// Two-step by design: choose a file, read what it would do, then decide. The
// preview is not a courtesy — it is the control that catches a misread decimal
// separator, a supplier list in the wrong units, or a file for a different
// venue. All three write plausible numbers into a thousand products and are
// invisible afterwards.
//
// Nothing is written until the confirm button, and the confirm button says how
// many products it will change.
// ---------------------------------------------------------------------------

import { useMemo, useRef, useState } from "react";
import { Upload, TriangleAlert, ArrowRight } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { CurrencyDisplay } from "@/components/shared/currency-display";
import { parseCsv } from "@/lib/csv";
import { readFirstSheetRows } from "@/lib/xlsx-grid";
import { useCanSeeCosts } from "@/components/shared/hidden-cost";
import { formatPercent } from "@/lib/format";
import { planPriceImport, type ImportPlan } from "@/engine/price-import";
import { useProductStore } from "@/stores/product-store";
import { updateProductAndCascade } from "@/stores/cascade-actions";
import { useRecipeStore } from "@/stores/recipe-store";
import { useSubRecipeStore } from "@/stores/sub-recipe-store";
import { useFoodCostTarget } from "@/stores/venue-store";
import { cascadePreviewRows, previewPriceCascade, priceChangeToProductChanges } from "@/engine/cascade-preview";
import { datedFilename, downloadCsv, toCsv } from "@/lib/csv";

/** Enough rows to judge the file by; the count says how many more there are. */
const PREVIEW_ROWS = 25;

export function PriceImportDialog() {
  const products = useProductStore((s) => s.products);
  const fileInput = useRef<HTMLInputElement>(null);
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [filename, setFilename] = useState("");
  const [applying, setApplying] = useState(false);
  const recipes = useRecipeStore((s) => s.recipes);
  const subRecipes = useSubRecipeStore((s) => s.subRecipes);
  const { target, tolerance } = useFoodCostTarget();
  const canSeeCosts = useCanSeeCosts();
  const line = target + tolerance;
  // What the file would do to every dish, from the same cascade the apply
  // runs, on a copy. Recomputed only when the plan or the catalogue changes.
  const cascade = useMemo(
    () => (plan && plan.changes.length > 0 ? previewPriceCascade(plan.changes, { products, subRecipes, recipes }, line) : null),
    [plan, products, subRecipes, recipes, line],
  );

  async function handleFile(file: File) {
    setFilename(file.name);
    // An Excel workbook is read as its first sheet, cell by cell, and goes
    // through the same planner as a CSV: one preview, one set of rules
    // (SUP-003). Anything else is read as CSV text.
    if (/\.xlsx$/i.test(file.name)) {
      try {
        setPlan(planPriceImport(await readFirstSheetRows(await file.arrayBuffer()), products));
      } catch (err) {
        setPlan({
          changes: [], unchanged: 0, matchedOn: null,
          problems: [{ line: 1, name: "", reason: `Could not read the workbook: ${err instanceof Error ? err.message : String(err)}` }],
        });
      }
      return;
    }
    setPlan(planPriceImport(parseCsv(await file.text()), products));
  }

  function reset() {
    setPlan(null);
    setFilename("");
    if (fileInput.current) fileInput.current.value = "";
  }

  function apply() {
    if (!plan) return;
    setApplying(true);
    try {
      /*
       * One cascade per product. Slower than re-costing everything once at the
       * end, and chosen anyway: this is the same path a manual price edit
       * takes, so an import cannot produce figures a hand edit would not.
       */
      let dishes = 0;
      for (const change of plan.changes) {
        // The same change the preview costed (cascade-preview.ts).
        const affected = updateProductAndCascade(change.product.id, priceChangeToProductChanges(change));
        dishes += affected.recipeIds.length;
      }
      toast.success(
        `Updated ${plan.changes.length} ${plan.changes.length === 1 ? "price" : "prices"}`,
        { description: `${dishes} dish re-costings triggered.` },
      );
      reset();
    } catch (err) {
      toast.error("Import failed", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setApplying(false);
    }
  }

  return (
    <div>
      <input
        ref={fileInput}
        type="file"
        accept=".csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        className="sr-only"
        aria-label="Supplier price list (CSV or Excel)"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleFile(f);
        }}
      />

      <Button variant="outline" onClick={() => fileInput.current?.click()}>
        <Upload className="mr-1 size-4" aria-hidden="true" />
        Import prices
      </Button>

      {plan && (
        <div className="mt-4 rounded-lg border p-4">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-medium">
                {filename} — nothing has been changed yet
              </h2>
              <p className="mt-1 text-xs text-muted-foreground">
                {plan.matchedOn ? (
                  <>
                    Read <strong>{plan.matchedOn.name}</strong> as the product
                    and <strong>{plan.matchedOn.price}</strong> as the price.{" "}
                  </>
                ) : null}
                {plan.changes.length} to change · {plan.unchanged} already
                current · {plan.problems.length} not applied
              </p>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={reset}>
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={apply}
                disabled={plan.changes.length === 0 || applying}
              >
                {/* The count is on the button on purpose: this is the last
                    moment anyone can tell 3 from 1.100. */}
                Apply {plan.changes.length}{" "}
                {plan.changes.length === 1 ? "price" : "prices"}
              </Button>
            </div>
          </div>

          {plan.problems.length > 0 && (
            <div
              role="alert"
              className="mb-3 rounded-md border border-status-warning/40 bg-status-warning-soft p-3"
            >
              <p className="flex items-center gap-2 text-sm font-medium text-status-warning">
                <TriangleAlert className="size-4" aria-hidden="true" />
                {plan.problems.length}{" "}
                {plan.problems.length === 1 ? "row" : "rows"} will not be applied
              </p>
              <ul className="mt-2 space-y-1 text-xs text-foreground/80">
                {plan.problems.slice(0, 8).map((p) => (
                  <li key={`${p.line}-${p.name}`}>
                    Line {p.line}
                    {p.name && <> · {p.name}</>} — {p.reason}
                  </li>
                ))}
              </ul>
              {plan.problems.length > 8 && (
                <p className="mt-1 text-xs text-foreground/80">
                  and {plan.problems.length - 8} more
                </p>
              )}
            </div>
          )}

          {plan.changes.length > 0 && (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Product</TableHead>
                    <TableHead className="text-right">Current</TableHead>
                    <TableHead className="text-right">New</TableHead>
                    <TableHead className="text-right">Change</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {plan.changes.slice(0, PREVIEW_ROWS).map((c) => (
                    <TableRow key={c.product.id}>
                      <TableCell className="font-medium">
                        {c.product.name}
                      </TableCell>
                      <TableCell className="text-right">
                        <CurrencyDisplay value={c.oldPrice} decimals={2} />
                      </TableCell>
                      <TableCell className="text-right">
                        <CurrencyDisplay value={c.newPrice} decimals={2} />
                      </TableCell>
                      <TableCell
                        className={
                          // Sorted biggest-first, so a misread separator is at
                          // the top; colour is supplementary to the sign.
                          Math.abs(c.percentChange) >= 50
                            ? "text-right font-medium text-status-warning"
                            : "text-right text-muted-foreground"
                        }
                      >
                        {c.percentChange > 0 ? "+" : ""}
                        {formatPercent(c.percentChange)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {plan.changes.length > PREVIEW_ROWS && (
                <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
                  <ArrowRight className="size-3" aria-hidden="true" />
                  Showing the {PREVIEW_ROWS} largest moves of{" "}
                  {plan.changes.length}.
                </p>
              )}
            </>
          )}

          {cascade && canSeeCosts && (
            <section className="mt-5" aria-labelledby="cascade-heading" data-testid="cascade-preview">
              <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h3 id="cascade-heading" className="text-sm font-medium">What it does to dishes</h3>
                  <p className="text-xs text-muted-foreground">
                    {cascade.dishes} {cascade.dishes === 1 ? "dish" : "dishes"} and {cascade.preparations}{" "}
                    {cascade.preparations === 1 ? "preparation" : "preparations"} re-cost.
                    {cascade.crossing.length > 0 && (
                      <strong className="text-status-danger">
                        {" "}{cascade.crossing.length} {cascade.crossing.length === 1 ? "dish goes" : "dishes go"} over
                        the {formatPercent(line)} food cost line.
                      </strong>
                    )}
                  </p>
                </div>
                <Button variant="outline" size="sm" disabled={cascade.lines.length === 0} onClick={() => {
                  const { headers, rows } = cascadePreviewRows(cascade);
                  downloadCsv(datedFilename("price-cascade-preview"), toCsv(headers, rows));
                }}>Download the full list</Button>
              </div>
              {cascade.lines.length === 0 ? (
                <p className="text-sm text-muted-foreground">No dish or preparation uses these products.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Dish or preparation</TableHead>
                      <TableHead className="text-right">Cost now</TableHead>
                      <TableHead className="text-right">After</TableHead>
                      <TableHead className="text-right">Food cost</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {cascade.lines.slice(0, PREVIEW_ROWS).map((l) => {
                      const crosses = cascade.crossing.includes(l);
                      return (
                        <TableRow key={l.id} data-testid="cascade-line">
                          <TableCell>
                            <span className="font-medium">{l.name}</span>
                            {l.kind === "preparation" && <span className="ml-1 text-xs text-muted-foreground">preparation</span>}
                          </TableCell>
                          <TableCell className="text-right"><CurrencyDisplay value={l.before.toFixed(4)} decimals={2} /></TableCell>
                          <TableCell className="text-right"><CurrencyDisplay value={l.after.toFixed(4)} decimals={2} /></TableCell>
                          <TableCell className={`text-right ${crosses ? "font-medium text-status-danger" : "text-muted-foreground"}`}>
                            {l.foodCostBefore === null ? "" : `${formatPercent(l.foodCostBefore)} → ${formatPercent(l.foodCostAfter ?? 0)}`}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
              {cascade.lines.length > PREVIEW_ROWS && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Showing {PREVIEW_ROWS} of {cascade.lines.length}; the download has every one.
                </p>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
