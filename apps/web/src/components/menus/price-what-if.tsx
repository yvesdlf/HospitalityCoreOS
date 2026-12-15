// ---------------------------------------------------------------------------
// MNU-003: try a batch of price changes on last period's sales
// ---------------------------------------------------------------------------
// Nothing is saved. The engine (engine/price-what-if.ts) does the sums in
// decimal and says what it assumed about volume, and this shows the
// assumption beside the result so a "+ 2,000" is never read as a forecast.
// ---------------------------------------------------------------------------

import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CurrencyDisplay } from "@/components/shared/currency-display";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CLASS_LABEL, type EngineeredDish, type MenuClass } from "@/engine/menu-engineering";
import { priceWhatIf, type PriceRule } from "@/engine/price-what-if";

const SELECT = "h-9 rounded-md border bg-transparent px-2 text-sm";

export function PriceWhatIf({ dishes }: { dishes: EngineeredDish[] }) {
  const [scope, setScope] = useState<"all" | MenuClass>("all");
  const [kind, setKind] = useState<PriceRule["kind"]>("PERCENT");
  const [value, setValue] = useState("5");
  const [roundTo, setRoundTo] = useState("0.50");
  const [volume, setVolume] = useState("0");

  const input = useMemo(() => dishes.map((d) => ({
    id: d.recipe.id, name: d.recipe.name, price: d.recipe.pricing.menuPrice || 0,
    cost: d.recipe.pricing.totalCog || 0, unitsSold: d.unitsSold,
  })), [dishes]);
  const chosen = useMemo(() => new Set(dishes.filter((d) => scope === "all" || d.classification === scope).map((d) => d.recipe.id)), [dishes, scope]);
  const n = Number(value);
  const rule: PriceRule | null = !Number.isFinite(n) || value.trim() === "" ? null
    : kind === "PERCENT" ? { kind, percent: n } : kind === "AMOUNT" ? { kind, amount: value.trim() } : { kind, percent: n };
  const w = useMemo(() => rule && priceWhatIf(input, chosen, rule, {
    roundTo: roundTo.trim() === "" ? null : roundTo.trim(), volumeChangePercent: Number(volume) || 0,
  }), [input, chosen, rule?.kind, value, roundTo, volume]); // eslint-disable-line react-hooks/exhaustive-deps
  const delta = w ? w.newContribution.minus(w.oldContribution) : null;

  return (
    <section aria-labelledby="what-if" className="space-y-3 rounded-lg border p-4">
      <h2 id="what-if" className="font-medium">Price what-if</h2>
      <p className="text-sm text-muted-foreground">Try a price change on this period's sales. Nothing is saved.</p>
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="wi-scope">Dishes</Label>
          <select id="wi-scope" className={SELECT} value={scope} onChange={(e) => setScope(e.target.value as typeof scope)}>
            <option value="all">All on the menu</option>
            {(["star", "plowhorse", "puzzle", "dog"] as const).map((c) => <option key={c} value={c}>{CLASS_LABEL[c]} only</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="wi-kind">Change</Label>
          <select id="wi-kind" className={SELECT} value={kind} onChange={(e) => setKind(e.target.value as PriceRule["kind"])}>
            <option value="PERCENT">By a percentage</option>
            <option value="AMOUNT">By an amount</option>
            <option value="TARGET_FOOD_COST">To a food cost %</option>
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="wi-value">{kind === "AMOUNT" ? "Amount" : "Percent"}</Label>
          <Input id="wi-value" className="w-24" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="wi-round">Round up to</Label>
          <Input id="wi-round" className="w-24" inputMode="decimal" value={roundTo} onChange={(e) => setRoundTo(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="wi-volume">Volume change % on changed dishes</Label>
          <Input id="wi-volume" className="w-24" inputMode="decimal" value={volume} onChange={(e) => setVolume(e.target.value)} />
        </div>
      </div>
      {w && delta && (
        <>
          <p className="text-sm" data-testid="what-if-summary">
            Contribution <CurrencyDisplay cost value={w.oldContribution.toFixed(2)} /> becomes{" "}
            <strong><CurrencyDisplay cost value={w.newContribution.toFixed(2)} /></strong>{" "}
            ({delta.gte(0) ? "+" : "−"}<CurrencyDisplay cost value={delta.abs().toFixed(2)} />). Food cost{" "}
            {w.oldFoodCostPercent ?? "—"} % becomes {w.newFoodCostPercent ?? "—"} %. {w.assumption}
          </p>
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Dish</TableHead>
                  <TableHead className="text-right">Price now</TableHead>
                  <TableHead className="text-right">New price</TableHead>
                  <TableHead className="text-right">Food cost</TableHead>
                  <TableHead className="text-right">Contribution change</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {w.lines.filter((l) => l.changed || l.skipped).map((l) => (
                  <TableRow key={l.id} data-testid="what-if-line">
                    <TableCell className="font-medium">{l.name}{l.skipped && <div className="text-xs text-muted-foreground">Left alone: {l.skipped}</div>}</TableCell>
                    <TableCell className="text-right tabular-nums"><CurrencyDisplay value={l.oldPrice.toFixed(2)} /></TableCell>
                    <TableCell className="text-right tabular-nums font-medium"><CurrencyDisplay value={l.newPrice.toFixed(2)} /></TableCell>
                    <TableCell className="text-right tabular-nums">{l.oldFoodCostPercent ?? "—"} → {l.newFoodCostPercent ?? "—"} %</TableCell>
                    <TableCell className="text-right tabular-nums"><CurrencyDisplay cost value={l.newContribution.minus(l.oldContribution).toFixed(2)} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </section>
  );
}
