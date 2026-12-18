// ---------------------------------------------------------------------------
// RCP-007: try another price or another ingredient on this recipe
// ---------------------------------------------------------------------------
// Nothing here saves. The figures come from recipeWhatIf on a copy of the
// lines as they are on screen; closing the dialog leaves the recipe exactly
// as it was.
// ---------------------------------------------------------------------------

import { useMemo, useState } from "react";
import { FlaskConical } from "lucide-react";
import type { IngredientLine, Product } from "@ccos/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CurrencyDisplay } from "@/components/shared/currency-display";
import { recipeWhatIf, type Substitute } from "@/engine/recipe-what-if";

export function RecipeWhatIfDialog({ lines, products, nameOf, wastePercent, inflationPercent, menuPrice }: {
  lines: IngredientLine[];
  products: Product[];
  nameOf: (l: IngredientLine) => string;
  wastePercent: number; inflationPercent: number; menuPrice: number | null;
}) {
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [subs, setSubs] = useState<Record<string, Substitute>>({});
  const r = useMemo(() => recipeWhatIf(
    lines.map((l) => ({ id: l.id, name: nameOf(l), productId: l.productId, nettQty: l.nettQty, nettUnit: l.nettUnit, refPercent: l.refPercent, costPerUnit: String(l.costPerUnit) })),
    { prices: Object.fromEntries(Object.entries(prices).filter(([, v]) => v.trim() !== "")), substitutes: subs },
    { wastePercent, inflationPercent, menuPrice },
  ), [lines, prices, subs, nameOf, wastePercent, inflationPercent, menuPrice]);

  return (
    <Dialog onOpenChange={(o) => { if (!o) { setPrices({}); setSubs({}); } }}>
      <DialogTrigger render={<Button variant="outline" />}>
        <FlaskConical className="mr-1 size-4" aria-hidden="true" />What if
      </DialogTrigger>
      <DialogContent className="sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>What if</DialogTitle>
          <DialogDescription>Try a new price or another ingredient. Nothing here is saved.</DialogDescription>
        </DialogHeader>
        <div className="max-h-[60vh] overflow-y-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Ingredient</TableHead>
                <TableHead>Use instead</TableHead>
                <TableHead>New price per unit</TableHead>
                <TableHead className="text-right">Now</TableHead>
                <TableHead className="text-right">Would be</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {lines.map((l, i) => {
                const res = r.lines[i];
                return (
                  <TableRow key={l.id} data-testid="what-if-line">
                    <TableCell>{res.name}{res.refused && <span role="alert" className="block text-xs text-status-warning">{res.refused}</span>}</TableCell>
                    <TableCell>
                      {l.productId ? (
                        <select aria-label={`Use instead of ${nameOf(l)}`} className="h-8 max-w-48 rounded-md border bg-transparent px-1 text-sm"
                          value={subs[l.id]?.productId ?? ""}
                          onChange={(e) => {
                            const p = products.find((x) => x.id === e.target.value);
                            setSubs((s) => {
                              const next = { ...s };
                              if (!p) delete next[l.id];
                              else next[l.id] = { productId: p.id, name: p.name, unit: p.yield_.nettUnit, refPercent: p.yield_.refPercent, costPerUnit: String(p.cost.grossPricePerUnit) };
                              return next;
                            });
                          }}>
                          <option value="">—</option>
                          {products.filter((p) => p.id !== l.productId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                      ) : <span className="text-xs text-muted-foreground">a sub-recipe</span>}
                    </TableCell>
                    <TableCell>
                      <Input aria-label={`New price for ${nameOf(l)}`} className="h-8 w-28" inputMode="decimal"
                        placeholder={Number(subs[l.id]?.costPerUnit ?? l.costPerUnit).toFixed(2)}
                        value={prices[l.id] ?? ""} onChange={(e) => setPrices((p) => ({ ...p, [l.id]: e.target.value }))} />
                    </TableCell>
                    <TableCell className="text-right tabular-nums"><CurrencyDisplay value={res.before} /></TableCell>
                    <TableCell className={`text-right tabular-nums ${res.changed ? "font-medium" : "text-muted-foreground"}`}><CurrencyDisplay value={res.after} /></TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
        <dl className="grid grid-cols-3 gap-3 text-sm" data-testid="what-if-totals">
          <div><dt className="text-muted-foreground">Cost of goods</dt><dd className="tabular-nums"><CurrencyDisplay value={r.cogBefore} /> → <CurrencyDisplay value={r.cogAfter} /></dd></div>
          <div><dt className="text-muted-foreground">Food cost</dt><dd className="tabular-nums">{r.foodCostBefore === null ? "no price" : `${r.foodCostBefore}% → ${r.foodCostAfter}%`}</dd></div>
          <div><dt className="text-muted-foreground">Margin</dt><dd className="tabular-nums">{r.marginBefore === null ? "no price" : <><CurrencyDisplay value={r.marginBefore} /> → <CurrencyDisplay value={r.marginAfter!} /></>}</dd></div>
        </dl>
      </DialogContent>
    </Dialog>
  );
}
