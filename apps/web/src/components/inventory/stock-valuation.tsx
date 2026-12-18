// ---------------------------------------------------------------------------
// What the stock was worth at the end of a day (INV-007)
// ---------------------------------------------------------------------------
// The figures are the database's (0230): the ledger up to the end of that
// day where the venue is, valued at the average cost of what had come in by
// then. The total adds only lines that have a value, and says how many do
// not, because a total that quietly leaves lines out reads as complete.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useState } from "react";
import Decimal from "decimal.js";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CurrencyDisplay } from "@/components/shared/currency-display";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fetchStockValuation, type ValuationLine } from "@/data/stock-valuation";
import { useAuthStore } from "@/stores/auth-store";
import { useToday } from "@/lib/today";
import { toCsv, downloadCsv } from "@/lib/csv";

export function StockValuation() {
  const orgId = useAuthStore((s) => s.activeOrg?.id ?? null);
  const today = useToday();
  const [date, setDate] = useState(today);
  const [lines, setLines] = useState<ValuationLine[] | null>(null);

  const load = useCallback(async () => {
    if (!orgId || !date) return;
    try {
      setLines(await fetchStockValuation(orgId, date));
    } catch (err) {
      toast.error("Could not value the stock", { description: err instanceof Error ? err.message : String(err) });
    }
  }, [orgId, date]);

  useEffect(() => { void load(); }, [load]);

  const totals = useMemo(() => {
    const all = lines ?? [];
    const valued = all.filter((l) => l.value !== null);
    const costsHidden = all.length > 0 && all.every((l) => l.averageCost === null && l.problem === null);
    return {
      value: valued.reduce((s, l) => s.plus(l.value!), new Decimal(0)),
      valued: valued.length,
      unvalued: all.length - valued.length,
      costsHidden,
    };
  }, [lines]);

  function exportCsv() {
    const rows = (lines ?? []).map((l) => [l.productName, l.category ?? "", l.onHand ?? "", l.unit ?? "", l.averageCost ?? "", l.value ?? "", l.problem ?? ""]);
    downloadCsv(`stock-valuation-${date}.csv`, toCsv(["Product", "Category", "On hand", "Unit", "Average cost", "Value", "Not valued because"], rows));
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="valuation-date">At the end of</Label>
          <Input id="valuation-date" type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} className="w-44" />
        </div>
        <Button variant="outline" onClick={exportCsv} disabled={!lines || lines.length === 0}>
          <Download aria-hidden="true" />
          Export CSV
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Valued at the average cost of everything received up to that day, not today's prices, so a past
        month-end does not change when prices move.
      </p>

      {lines && (
        <p className="text-sm" data-testid="valuation-total">
          {totals.costsHidden ? (
            "Quantities only: what stock cost is not shown to you."
          ) : (
            <>
              <strong><CurrencyDisplay value={totals.value.toNumber()} /></strong> across {totals.valued}{" "}
              {totals.valued === 1 ? "product" : "products"}.
              {totals.unvalued > 0 && ` ${totals.unvalued} more ${totals.unvalued === 1 ? "is" : "are"} held but not in that figure (see below).`}
            </>
          )}
        </p>
      )}

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Product</TableHead>
            <TableHead className="text-right">On hand</TableHead>
            <TableHead className="text-right">Average cost</TableHead>
            <TableHead className="text-right">Value</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {(lines ?? []).length === 0 ? (
            <TableRow><TableCell colSpan={4} className="text-center text-muted-foreground">{lines ? "Nothing was held at the end of that day." : "Loading…"}</TableCell></TableRow>
          ) : (
            lines!.map((l) => (
              <TableRow key={l.productId} data-testid="valuation-line">
                <TableCell>
                  <span className="font-medium">{l.productName}</span>
                  {l.problem && <span className="block text-xs text-status-warning">{l.problem}</span>}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {l.onHand === null ? "—" : `${l.onHand.toLocaleString(undefined, { maximumFractionDigits: 3 })} ${l.unit ?? ""}`}
                </TableCell>
                <TableCell className="text-right tabular-nums">{l.averageCost === null ? "—" : <CurrencyDisplay value={Number(l.averageCost)} />}</TableCell>
                <TableCell className="text-right tabular-nums">{l.value === null ? "—" : <CurrencyDisplay value={Number(l.value)} />}</TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}
