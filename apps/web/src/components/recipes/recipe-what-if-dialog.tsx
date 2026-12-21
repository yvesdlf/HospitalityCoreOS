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
import { Sparkles } from "lucide-react";
import { toast } from "sonner";
import { suggestSubstitutes, matchIdeas, impactOf, type Suggestion } from "@/engine/substitute-suggest";
import { runAi } from "@/engine/ai/client";
import { substitutionIdeasRequest, parseIdeas } from "@/engine/ai/tasks";
import { useAiStore, platformCall, venueCall } from "@/stores/ai-store";

/*
 * AI-006: for one line, the catalogue's own candidates with what each would
 * change, and optionally the AI's ideas matched to what is stocked.
 */
function Suggestions({ line, products, dish, onPick }: {
  line: IngredientLine; products: Product[]; dish: string; onPick: (p: Product) => void;
}) {
  const ai = useAiStore();
  const current = products.find((p) => p.id === line.productId);
  const sl = { productId: line.productId!, nettQty: line.nettQty, nettUnit: line.nettUnit, refPercent: line.refPercent };
  const [fromAi, setFromAi] = useState<{ list: Suggestion[]; notStocked: string[] } | null>(null);
  const [asking, setAsking] = useState(false);
  const list = useMemo(() => suggestSubstitutes(sl, products), [line, products]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!current) return null;

  async function ask() {
    setAsking(true);
    try {
      const answer = await runAi(substitutionIdeasRequest(dish, current!.name, products.filter((p) => p.status === "ACTIVE").map((p) => p.name)), {
        providerId: ai.providerId, apiKey: ai.apiKey, model: ai.model, baseUrl: ai.baseUrl, keySource: ai.keySource,
        platform: platformCall("substitution"), venue: venueCall("substitution"),
      });
      const m = matchIdeas(parseIdeas(answer.text), products, current!.id);
      setFromAi({ list: m.stocked.map((p) => ({ product: p, ...impactOf(sl, current!, p), why: ["the AI's idea"] })), notStocked: m.notStocked });
    } catch (err) {
      toast.error("No ideas from the AI", { description: err instanceof Error ? err.message : String(err) });
    } finally { setAsking(false); }
  }

  const row = (s: Suggestion) => (
    <li key={s.product.id} className="flex flex-wrap items-baseline gap-x-2">
      <button type="button" className="font-medium underline-offset-2 hover:underline" onClick={() => onPick(s.product)}>{s.product.name}</button>
      <span className="tabular-nums">{s.costDelta === null ? "cost not comparable" : <>{Number(s.costDelta) > 0 ? "+" : ""}<CurrencyDisplay value={s.costDelta} /> on this line</>}</span>
      <span className="tabular-nums">{s.kcalDelta === null ? "energy unknown" : `${s.kcalDelta > 0 ? "+" : ""}${s.kcalDelta} kcal on this line`}</span>
      {s.allergensAdded.length > 0 && <span className="font-medium text-status-danger">adds {s.allergensAdded.join(", ")}</span>}
      {s.allergensRemoved.length > 0 && <span className="text-muted-foreground">removes {s.allergensRemoved.join(", ")}</span>}
      <span className="text-muted-foreground">({s.why.join("; ")})</span>
    </li>
  );
  return (
    <div className="mt-1 space-y-1 text-xs">
      {list.length ? <ul className="space-y-0.5">{list.map(row)}</ul> : <p className="text-muted-foreground">Nothing else stocked in {current.category}.</p>}
      {fromAi && (fromAi.list.length || fromAi.notStocked.length ? <ul className="space-y-0.5 border-t pt-1">{fromAi.list.map(row)}
        {fromAi.notStocked.length > 0 && <li className="text-muted-foreground">Not stocked, so not costed: {fromAi.notStocked.join(", ")}</li>}</ul>
        : <p className="text-muted-foreground">The AI had no ideas.</p>)}
      <Button variant="ghost" size="sm" className="h-6 px-1 text-xs" disabled={asking} onClick={() => void ask()}>
        <Sparkles className="mr-1 size-3" aria-hidden="true" />{asking ? "Asking…" : "Ask the AI for ideas"}
      </Button>
    </div>
  );
}

export function RecipeWhatIfDialog({ lines, products, nameOf, wastePercent, inflationPercent, menuPrice, dish = "this dish" }: {
  dish?: string;
  lines: IngredientLine[];
  products: Product[];
  nameOf: (l: IngredientLine) => string;
  wastePercent: number; inflationPercent: number; menuPrice: number | null;
}) {
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [subs, setSubs] = useState<Record<string, Substitute>>({});
  const [suggesting, setSuggesting] = useState<string | null>(null);
  const pick = (lineId: string, p: Product) => setSubs((s) => ({ ...s, [lineId]: { productId: p.id, name: p.name, unit: p.yield_.nettUnit, refPercent: p.yield_.refPercent, costPerUnit: String(p.cost.grossPricePerUnit) } }));
  const r = useMemo(() => recipeWhatIf(
    lines.map((l) => ({ id: l.id, name: nameOf(l), productId: l.productId, nettQty: l.nettQty, nettUnit: l.nettUnit, refPercent: l.refPercent, costPerUnit: String(l.costPerUnit) })),
    { prices: Object.fromEntries(Object.entries(prices).filter(([, v]) => v.trim() !== "")), substitutes: subs },
    { wastePercent, inflationPercent, menuPrice },
  ), [lines, prices, subs, nameOf, wastePercent, inflationPercent, menuPrice]);

  // Energy and allergens of the swaps chosen, from the catalogue's figures.
  const swapEffects = useMemo(() => {
    let kcal: number | null = 0; const added = new Set<string>();
    for (const l of lines) {
      const sub = subs[l.id]; if (!sub || !l.productId) continue;
      const cur = products.find((p) => p.id === l.productId); const next = products.find((p) => p.id === sub.productId);
      if (!cur || !next) continue;
      const e = impactOf({ productId: l.productId, nettQty: l.nettQty, nettUnit: l.nettUnit, refPercent: l.refPercent }, cur, next);
      kcal = kcal === null || e.kcalDelta === null ? null : kcal + e.kcalDelta;
      e.allergensAdded.forEach((a) => added.add(a));
    }
    return { any: Object.keys(subs).length > 0, kcal, added: [...added] };
  }, [lines, subs, products]);

  return (
    <Dialog onOpenChange={(o) => { if (!o) { setPrices({}); setSubs({}); setSuggesting(null); } }}>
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
                      {l.productId && (suggesting === l.id
                        ? <Suggestions line={l} products={products} dish={dish} onPick={(p) => pick(l.id, p)} />
                        : <button type="button" className="mt-1 block text-xs text-muted-foreground underline-offset-2 hover:underline" onClick={() => setSuggesting(l.id)}>Suggest</button>)}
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
        {swapEffects.any && (
          <p className="text-sm" data-testid="what-if-swap-effects">
            Energy for the whole recipe: {swapEffects.kcal === null ? "unknown for at least one swap" : `${swapEffects.kcal > 0 ? "+" : ""}${swapEffects.kcal} kcal`}.
            {swapEffects.added.length > 0 && <span className="ml-1 font-medium text-status-danger">Would add {swapEffects.added.join(", ")} to the dish.</span>}
          </p>
        )}
        <dl className="grid grid-cols-3 gap-3 text-sm" data-testid="what-if-totals">
          <div><dt className="text-muted-foreground">Cost of goods</dt><dd className="tabular-nums"><CurrencyDisplay value={r.cogBefore} /> → <CurrencyDisplay value={r.cogAfter} /></dd></div>
          <div><dt className="text-muted-foreground">Food cost</dt><dd className="tabular-nums">{r.foodCostBefore === null ? "no price" : `${r.foodCostBefore}% → ${r.foodCostAfter}%`}</dd></div>
          <div><dt className="text-muted-foreground">Margin</dt><dd className="tabular-nums">{r.marginBefore === null ? "no price" : <><CurrencyDisplay value={r.marginBefore} /> → <CurrencyDisplay value={r.marginAfter!} /></>}</dd></div>
        </dl>
      </DialogContent>
    </Dialog>
  );
}
