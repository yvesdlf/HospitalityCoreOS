// ---------------------------------------------------------------------------
// NUT-005: nutrition from a USDA FoodData Central download
// ---------------------------------------------------------------------------
// Choose FDC's JSON, read the plan, tick what to take, then write (AGENTS
// §10). Matching by name only suggests; a weak match is shown and left
// unticked, and any line can be pointed at another food. Only the nutrients the
// food has are written, and the product is flagged USDA with the FDC id.
// Allergens are never touched.
// ---------------------------------------------------------------------------

import { useMemo, useRef, useState } from "react";
import { Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { importUsdaNutrition } from "@/data/catalogue";
import { parseFdc, planUsdaImport, type FdcFood, type NutrientKey } from "@/engine/usda-import";
import { useProductStore } from "@/stores/product-store";

const LABEL: Record<NutrientKey, string> = {
  kcal: "kcal", fatG: "fat", carbsG: "carbohydrate", proteinG: "protein", sodiumMg: "sodium",
  vitAMg: "vitamin A", vitCMg: "vitamin C", calciumMg: "calcium", ironMg: "iron",
};

export function UsdaImportDialog() {
  const products = useProductStore((s) => s.products);
  const fileInput = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [foods, setFoods] = useState<FdcFood[]>([]);
  const [skipped, setSkipped] = useState(0);
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);

  const plan = useMemo(() => (foods.length === 0 ? [] : planUsdaImport(
    products.map((p) => ({ id: p.id, name: p.name, nutrition: p.nutrition ?? null })), foods, chosen,
  )).filter((l) => l.food !== null), [products, foods, chosen]);
  const isTicked = (id: string, suggested: boolean) => ticked[id] ?? suggested;
  const toWrite = plan.filter((l) => l.food && l.changes.length > 0 && isTicked(l.productId, l.suggested));

  async function read(file: File) {
    try {
      const { foods: f, skipped: s } = parseFdc(await file.text());
      setFoods(f); setSkipped(s); setChosen({}); setTicked({}); setOpen(true);
      if (f.length === 0) toast.error("No foods found in that file", { description: "Use a FoodData Central JSON download." });
    } catch (err) {
      toast.error("That file is not FoodData Central JSON", { description: err instanceof Error ? err.message : String(err) });
    }
  }

  async function write() {
    setBusy(true);
    try {
      const lines = toWrite.map((l) => ({
        productId: l.productId, fdcId: l.food!.fdcId,
        values: Object.fromEntries(l.changes.map((c) => [c.key, c.to])),
      }));
      const { written, failed } = await importUsdaNutrition(lines);
      // Keep the catalogue on screen in step with what was written.
      useProductStore.setState((s) => ({
        products: s.products.map((p) => {
          const l = lines.find((x) => x.productId === p.id);
          return l && written.includes(p.id) ? { ...p, nutrition: { ...p.nutrition, ...l.values } } : p;
        }),
      }));
      if (failed.length > 0) {
        toast.error(`${written.length} written, ${failed.length} not`, {
          description: failed.map((f) => `${products.find((p) => p.id === f.productId)?.name ?? f.productId}: ${f.reason}`).join("; "),
        });
      } else {
        toast.success(`Nutrition taken from USDA for ${written.length} product${written.length === 1 ? "" : "s"}`);
        setOpen(false);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <input ref={fileInput} type="file" accept=".json,application/json" className="hidden" aria-label="USDA FoodData Central file"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) void read(f); e.target.value = ""; }} />
      <Button variant="outline" onClick={() => fileInput.current?.click()}>
        <Upload className="mr-1 size-4" aria-hidden="true" />Nutrition from USDA
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>Nutrition from USDA FoodData Central</DialogTitle>
            <DialogDescription>
              {foods.length} food{foods.length === 1 ? "" : "s"} read{skipped > 0 ? `, ${skipped} without a name or id left out` : ""}.
              Matches are by name. Check each one: USDA figures describe a generic food, not your supplier's
              product. Nutrients the food does not list are left as they are. Allergens are not changed.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[55vh] overflow-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-8" />
                  <TableHead>Product</TableHead>
                  <TableHead>USDA food</TableHead>
                  <TableHead>Would change</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {plan.length === 0 && (
                  <TableRow><TableCell colSpan={4} className="text-muted-foreground">No product's name matches a food in this file.</TableCell></TableRow>
                )}
                {plan.map((l) => (
                  <TableRow key={l.productId} data-testid="usda-line">
                    <TableCell>
                      <input type="checkbox" aria-label={`Take ${l.productName}`} disabled={l.changes.length === 0}
                        checked={l.changes.length > 0 && isTicked(l.productId, l.suggested)}
                        onChange={(e) => setTicked({ ...ticked, [l.productId]: e.target.checked })} />
                    </TableCell>
                    <TableCell className="font-medium">{l.productName}</TableCell>
                    <TableCell>
                      <select aria-label={`Food for ${l.productName}`} className="max-w-xs rounded border bg-background px-1 py-0.5 text-sm"
                        value={l.food!.fdcId} onChange={(e) => setChosen({ ...chosen, [l.productId]: e.target.value })}>
                        {foods.map((f) => <option key={f.fdcId} value={f.fdcId}>{f.description} (FDC {f.fdcId})</option>)}
                      </select>
                      {!l.suggested && l.changes.length > 0 && <div className="text-xs text-status-warning">weak match: check it</div>}
                    </TableCell>
                    <TableCell className="text-xs">
                      {l.changes.length === 0 ? <span className="text-muted-foreground">already the same</span>
                        : l.changes.map((c) => `${LABEL[c.key]} ${c.from ?? "–"} → ${c.to}`).join(", ")}
                      {l.missing.length > 0 && <div className="text-muted-foreground">not listed, left as is: {l.missing.map((k) => LABEL[k]).join(", ")}</div>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={() => void write()} disabled={busy || toWrite.length === 0}>
              Take nutrition for {toWrite.length} product{toWrite.length === 1 ? "" : "s"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
