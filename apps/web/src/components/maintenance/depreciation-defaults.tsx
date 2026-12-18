// ---------------------------------------------------------------------------
// Each venue's default useful life, residual and method per asset category
// (0273). An asset with no life of its own takes its category's, and the
// register marks it "(default)". Changing one moves every asset that uses it,
// so the database keeps who changed what and when.
// ---------------------------------------------------------------------------
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fetchDepreciationDefaults, saveDepreciationDefault, type DepreciationDefault } from "@/data/asset-lifecycle";
import { formatLife, type DepreciationMethod } from "@/engine/asset-lifecycle";

const formatDateTime = (iso: string) => new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });

const SELECT = "h-8 rounded-md border bg-transparent px-2 text-sm";

function label(category: string): string {
  if (category === "*") return "Anything else";
  return category.charAt(0) + category.slice(1).toLowerCase().replace(/_/g, " ");
}

export function DepreciationDefaults({ onChanged }: { onChanged: () => void | Promise<void> }) {
  const [rows, setRows] = useState<DepreciationDefault[] | null>(null);
  const load = useCallback(async () => {
    try { setRows(await fetchDepreciationDefaults()); } catch { setRows([]); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  // Read behind Costs: somebody without it sees nothing to check, so nothing.
  if (!rows || rows.length === 0) return null;
  return (
    <section className="space-y-2" data-testid="depreciation-defaults">
      <h3 className="text-sm font-medium">Default depreciation by category</h3>
      <p className="text-xs text-muted-foreground">
        Used for any asset without its own useful life. Straight line with no residual value is what an auditor expects
        unless you know what the equipment will sell for. Every change is kept with who made it and when.
      </p>
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Category</TableHead>
              <TableHead>Useful life</TableHead>
              <TableHead>Residual % of cost</TableHead>
              <TableHead>Method</TableHead>
              <TableHead>Last changed</TableHead>
              <TableHead><span className="sr-only">Save</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((d) => <DefaultRow key={d.id} d={d} onSaved={async () => { await load(); await onChanged(); }} />)}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}

function DefaultRow({ d, onSaved }: { d: DepreciationDefault; onSaved: () => Promise<void> }) {
  const [years, setYears] = useState(String(Math.floor(d.lifeMonths / 12)));
  const [months, setMonths] = useState(String(d.lifeMonths % 12));
  const [residual, setResidual] = useState(d.residualPercent);
  const [method, setMethod] = useState<DepreciationMethod>(d.method);
  const lifeMonths = Number(years || 0) * 12 + Number(months || 0);
  const changed = lifeMonths !== d.lifeMonths || Number(residual) !== Number(d.residualPercent) || method !== d.method;
  const valid = Number.isInteger(lifeMonths) && lifeMonths >= 1 && lifeMonths <= 1200 && Number(residual) >= 0 && Number(residual) < 100;
  return (
    <TableRow data-category={d.category}>
      <TableCell className="font-medium">{label(d.category)}</TableCell>
      <TableCell>
        <div className="flex items-center gap-1">
          <Input aria-label={`${label(d.category)} years`} className="h-8 w-16" type="number" min={0} max={100} value={years} onChange={(e) => setYears(e.target.value)} /> y
          <Input aria-label={`${label(d.category)} months`} className="h-8 w-16" type="number" min={0} max={11} value={months} onChange={(e) => setMonths(e.target.value)} /> m
        </div>
        <div className="text-xs text-muted-foreground">{valid ? formatLife(lifeMonths) : "1 month to 100 years"}</div>
      </TableCell>
      <TableCell>
        <Input aria-label={`${label(d.category)} residual percent`} className="h-8 w-20" inputMode="decimal" value={residual} onChange={(e) => setResidual(e.target.value)} />
      </TableCell>
      <TableCell>
        <select aria-label={`${label(d.category)} method`} className={SELECT} value={method} onChange={(e) => setMethod(e.target.value as DepreciationMethod)}>
          <option value="STRAIGHT_LINE">Straight line</option>
          <option value="DECLINING_BALANCE">Declining balance</option>
        </select>
      </TableCell>
      <TableCell className="text-xs text-muted-foreground">
        {d.updatedByEmail ? `${d.updatedByEmail}, ${formatDateTime(d.updatedAt)}` : "Starting default"}
      </TableCell>
      <TableCell>
        <Button size="sm" variant="outline" disabled={!changed || !valid} onClick={async () => {
          try { await saveDepreciationDefault(d.id, lifeMonths, residual, method); toast.success("Default saved"); await onSaved(); }
          catch (e) { toast.error((e as Error).message); }
        }}>Save</Button>
      </TableCell>
    </TableRow>
  );
}
