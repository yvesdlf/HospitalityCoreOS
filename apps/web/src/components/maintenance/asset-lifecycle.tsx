// ---------------------------------------------------------------------------
// What each asset has cost over its life, and what it is still worth
// (AST-007, AST-008)
// ---------------------------------------------------------------------------
// The figures come from 0239, gated there: a reader without Costs sees hours
// and jobs but no money, and the table says so rather than showing zeros.
// Depreciation is computed by engine/asset-lifecycle.ts, so the screen and
// the accountant's CSV are the same arithmetic.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";
import Decimal from "decimal.js";
import { Download, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CurrencyDisplay } from "@/components/shared/currency-display";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fetchWholeLifeCosts, saveDepreciation, type WholeLifeRow } from "@/data/asset-lifecycle";
import {
  REPLACE_LABEL, bookValueOn, depreciationProblem, depreciationSchedule, formatLife, replaceSignal, type DepreciationMethod,
} from "@/engine/asset-lifecycle";
import { DepreciationDefaults } from "./depreciation-defaults";
import { DisposalHistory } from "./disposal-history";
import { useToday } from "@/lib/today";
import { datedFilename, downloadCsv, toCsv } from "@/lib/csv";

const SELECT = "h-9 rounded-md border bg-transparent px-2 text-sm";

function scheduleOf(r: WholeLifeRow) {
  if (r.purchaseCost === null || r.lifeMonths === null) return null;
  const input = {
    cost: r.purchaseCost, residual: r.residualValue ?? 0, lifeMonths: r.lifeMonths,
    method: r.method, rate: r.rate, startOn: r.commissionedOn,
  };
  if (depreciationProblem(input)) return null;
  return depreciationSchedule({ ...input, startOn: r.commissionedOn! });
}

function whyNotScheduled(r: WholeLifeRow): string {
  if (r.purchaseCost === null) return r.costsShown ? "no purchase cost" : "costs not shown to you";
  if (r.lifeMonths === null) return "no useful life set";
  return depreciationProblem({
    cost: r.purchaseCost, residual: r.residualValue ?? 0, lifeMonths: r.lifeMonths,
    method: r.method, rate: r.rate, startOn: r.commissionedOn,
  }) ?? "";
}

export function depreciationCsv(rows: WholeLifeRow[]): string {
  const out: (string | number | null)[][] = [];
  for (const r of rows) {
    const s = scheduleOf(r);
    if (!s) {
      // Listed, with why, so the accountant is not left wondering where it went.
      out.push([r.code, r.name, null, null, null, null, null, null, null, null, `Not scheduled: ${whyNotScheduled(r)}`]);
      continue;
    }
    for (const y of s) {
      out.push([r.code, r.name, r.method === "STRAIGHT_LINE" ? "Straight line" : "Declining balance",
        `${y.year}${y.months < 12 ? ` (${y.months} months)` : ""}`, y.from, y.to, y.opening.toFixed(2), y.charge.toFixed(2), y.accumulated.toFixed(2), y.closing.toFixed(2), null]);
    }
  }
  return toCsv(["Asset code", "Asset", "Method", "Year", "From", "To", "Opening value", "Depreciation", "Accumulated", "Closing value", "Note"], out);
}

export function AssetLifecycle() {
  const today = useToday();
  const [rows, setRows] = useState<WholeLifeRow[] | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { setRows(await fetchWholeLifeCosts()); }
    catch (e) { toast.error((e as Error).message); setRows([]); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (rows === null) return <p className="text-sm text-muted-foreground">Loading…</p>;
  const anyHidden = rows.some((r) => !r.costsShown);
  const repairsHidden = rows.some((r) => r.costsShown && !r.repairsShown);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Bought, plus repair parts, plus metered energy, over each asset's life. Labour is shown in hours.
          {anyHidden && " Costs are not shown to you, so money columns are blank, not zero."}
          {repairsHidden && " Repair parts are purchase requisitions, which you cannot read, so repairs are blank."}
        </p>
        <Button size="sm" variant="outline" onClick={() => downloadCsv(datedFilename("depreciation"), depreciationCsv(rows))}>
          <Download className="size-4" aria-hidden="true" />Depreciation CSV
        </Button>
      </div>
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Asset</TableHead>
              <TableHead className="text-right">Age</TableHead>
              <TableHead className="text-right">Bought</TableHead>
              <TableHead className="text-right">Repairs</TableHead>
              <TableHead className="text-right">Energy</TableHead>
              <TableHead className="text-right">Whole life</TableHead>
              <TableHead className="text-right">Labour</TableHead>
              <TableHead className="text-right">Book value</TableHead>
              <TableHead>Replace?</TableHead>
              <TableHead><span className="sr-only">Depreciation</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => {
              const s = scheduleOf(r);
              const parts = [r.purchaseCost, r.repairsCost, r.energyCost];
              const whole = parts.every((p) => p !== null)
                ? parts.reduce((a, p) => a.plus(p!), new Decimal(0)) : null;
              // Hidden repairs are judged as none for the life rule only, and
              // the cell says repairs could not be weighed.
              const signal = replaceSignal({ purchaseCost: r.purchaseCost, repairsLast12: r.repairsCostYear ?? 0, ageYears: r.ageYears, lifeMonths: r.lifeMonths });
              const repairsUnknown = r.purchaseCost !== null && r.repairsCostYear === null;
              return [
                <TableRow key={r.assetId} data-asset={r.code}>
                  <TableCell>
                    <div className="font-medium">{r.name}</div>
                    <div className="text-xs text-muted-foreground">{r.code} · {r.jobs} {r.jobs === 1 ? "job" : "jobs"}</div>
                  </TableCell>
                  <TableCell className="text-right">
                    {r.ageYears === null ? "—" : `${r.ageYears} y`}
                    {r.lifeMonths !== null && (
                      <div className="text-xs text-muted-foreground">
                        of {formatLife(r.lifeMonths)}{r.lifeIsDefault && " (default)"}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="text-right">{r.purchaseCost === null ? "—" : <CurrencyDisplay value={Number(r.purchaseCost)} />}</TableCell>
                  <TableCell className="text-right">{r.repairsCost === null ? "—" : <CurrencyDisplay value={Number(r.repairsCost)} />}</TableCell>
                  <TableCell className="text-right">
                    {r.energyCost === null ? "—" : <CurrencyDisplay value={Number(r.energyCost)} />}
                    {r.energyUnpriced && <div className="text-xs text-muted-foreground">a meter has no price</div>}
                  </TableCell>
                  <TableCell className="text-right font-medium">{whole === null ? "—" : <CurrencyDisplay value={whole.toNumber()} />}</TableCell>
                  <TableCell className="text-right">{r.labourHours} h</TableCell>
                  <TableCell className="text-right">
                    {s ? <CurrencyDisplay value={bookValueOn(s, r.purchaseCost!, today).toNumber()} />
                       : <span className="text-xs text-muted-foreground">{whyNotScheduled(r)}</span>}
                  </TableCell>
                  <TableCell className="text-xs">
                    {signal.length === 0 ? "No" : signal.map((k) => REPLACE_LABEL[k]).join("; ")}
                    {repairsUnknown && <div className="text-muted-foreground">repairs not weighed: not shown to you</div>}
                  </TableCell>
                  <TableCell className="text-right">
                    {r.costsShown && r.purchaseCost !== null && (
                      <Button size="sm" variant="ghost" onClick={() => setEditing(editing === r.assetId ? null : r.assetId)}>
                        <Pencil className="size-4" aria-hidden="true" /><span className="sr-only">Depreciation for {r.name}</span>
                      </Button>
                    )}
                  </TableCell>
                </TableRow>,
                editing === r.assetId && (
                  <TableRow key={`${r.assetId}-edit`}>
                    <TableCell colSpan={10}>
                      <DepreciationForm row={r} onDone={async () => { setEditing(null); await load(); }} />
                    </TableCell>
                  </TableRow>
                ),
              ];
            })}
          </TableBody>
        </Table>
      </div>
      <DepreciationDefaults onChanged={load} />
      <DisposalHistory />
    </div>
  );
}

function DepreciationForm({ row, onDone }: { row: WholeLifeRow; onDone: () => Promise<void> }) {
  const [years, setYears] = useState(String(Math.floor((row.lifeMonths ?? 60) / 12)));
  const [months, setMonths] = useState(String((row.lifeMonths ?? 60) % 12));
  const lifeMonths = Number(years || 0) * 12 + Number(months || 0);
  const [residual, setResidual] = useState(row.residualValue === null ? "0" : new Decimal(row.residualValue).toFixed(2));
  const [method, setMethod] = useState<DepreciationMethod>(row.method);
  const [ratePct, setRatePct] = useState(row.rate === null ? "" : String(Math.round(row.rate * 10000) / 100));
  const [busy, setBusy] = useState(false);
  const rate = ratePct.trim() === "" ? null : Number(ratePct) / 100;
  const problem = depreciationProblem({
    cost: row.purchaseCost ?? 0, residual: residual || 0, lifeMonths, method, rate, startOn: row.commissionedOn,
  });
  return (
    <form className="flex flex-wrap items-end gap-3" onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true);
      try {
        await saveDepreciation(row.assetId, { lifeMonths, residualValue: residual || "0", method, rate });
        toast.success("Depreciation saved");
        await onDone();
      } catch (err) { toast.error((err as Error).message); }
      finally { setBusy(false); }
    }}>
      <div className="space-y-1">
        <Label htmlFor={`life-${row.assetId}`}>Useful life: years</Label>
        <Input id={`life-${row.assetId}`} className="w-20" type="number" min={0} max={100} step={1} value={years} onChange={(e) => setYears(e.target.value)} />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`lifem-${row.assetId}`}>and months</Label>
        <Input id={`lifem-${row.assetId}`} className="w-20" type="number" min={0} max={11} step={1} value={months} onChange={(e) => setMonths(e.target.value)} />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`res-${row.assetId}`}>Residual value</Label>
        <Input id={`res-${row.assetId}`} className="w-32" inputMode="decimal" value={residual} onChange={(e) => setResidual(e.target.value)} />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`m-${row.assetId}`}>Method</Label>
        <select id={`m-${row.assetId}`} className={SELECT} value={method} onChange={(e) => setMethod(e.target.value as DepreciationMethod)}>
          <option value="STRAIGHT_LINE">Straight line</option>
          <option value="DECLINING_BALANCE">Declining balance</option>
        </select>
      </div>
      {method === "DECLINING_BALANCE" && (
        <div className="space-y-1">
          <Label htmlFor={`r-${row.assetId}`}>Rate % (blank: twice straight line)</Label>
          <Input id={`r-${row.assetId}`} className="w-24" inputMode="decimal" value={ratePct} onChange={(e) => setRatePct(e.target.value)} />
        </div>
      )}
      <Button size="sm" type="submit" disabled={busy || !!problem}>Save</Button>
      {problem && <span className="text-xs text-muted-foreground">Cannot schedule: {problem}</span>}
    </form>
  );
}
