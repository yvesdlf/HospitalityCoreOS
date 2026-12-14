// ---------------------------------------------------------------------------
// Par by place and day (INV-004)
// ---------------------------------------------------------------------------
// The product's own par stays the default. This lists the exceptions: a
// smaller par in the bar store, a bigger one on Saturdays. The database keeps
// one rule per product, place and day, and par_for() picks the most specific;
// the stock list and ordering use the same rule (engine/par-levels.ts).
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useState } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  addParRule, deleteParRule, fetchParRules, fetchStockPlaces,
} from "@/data/repository";
import { WEEKDAYS, type ParRule } from "@/engine/par-levels";
import { useCanWriteSection } from "@/stores/access-store";
import { useProductStore } from "@/stores/product-store";

const said = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function ParRulesPanel({ onChanged }: { onChanged?: () => void }) {
  const products = useProductStore((s) => s.products);
  const canWrite = useCanWriteSection("INVENTORY");
  const [rules, setRules] = useState<ParRule[]>([]);
  const [places, setPlaces] = useState<{ id: string; name: string }[]>([]);
  const [productId, setProductId] = useState("");
  const [placeId, setPlaceId] = useState("");
  const [weekday, setWeekday] = useState("");
  const [par, setPar] = useState("");
  const [point, setPoint] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const [r, p] = await Promise.all([fetchParRules(), fetchStockPlaces()]);
      setRules(r);
      setPlaces(p);
    } catch (err) {
      toast.error("Could not load par levels", { description: said(err) });
    }
  }
  useEffect(() => { void load(); }, []);

  const name = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const placeName = useMemo(() => new Map(places.map((p) => [p.id, p.name])), [places]);
  const active = useMemo(
    () => products.filter((p) => p.status === "ACTIVE").sort((a, b) => a.name.localeCompare(b.name)),
    [products],
  );
  const sorted = useMemo(
    () => [...rules].sort((a, b) =>
      (name.get(a.productId)?.name ?? "").localeCompare(name.get(b.productId)?.name ?? "") ||
      (a.locationId ?? "").localeCompare(b.locationId ?? "") || (a.weekday ?? 0) - (b.weekday ?? 0)),
    [rules, name],
  );

  const parNum = Number(par);
  const pointNum = point.trim() === "" ? null : Number(point);
  const valid =
    productId !== "" && (placeId !== "" || weekday !== "") &&
    par.trim() !== "" && Number.isFinite(parNum) && parNum > 0 &&
    (pointNum === null || (Number.isFinite(pointNum) && pointNum >= 0 && pointNum <= parNum));

  async function add() {
    if (!valid) return;
    setBusy(true);
    try {
      const rule = await addParRule({
        productId, locationId: placeId || null, weekday: weekday ? Number(weekday) : null,
        parLevel: parNum, reorderPoint: pointNum,
      });
      setRules((r) => [...r, rule]);
      setPar(""); setPoint("");
      toast.success("Par level added");
      onChanged?.();
    } catch (err) {
      toast.error("Could not add that par level", { description: said(err) });
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    try {
      await deleteParRule(id);
      setRules((r) => r.filter((x) => x.id !== id));
      onChanged?.();
    } catch (err) {
      toast.error("Could not remove that par level", { description: said(err) });
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        A product's own par applies everywhere, every day. Add a different one for a
        place, a day of the week, or both. The most specific one applies.
      </p>

      {canWrite && (
        <div className="grid gap-3 rounded-lg border p-4 sm:grid-cols-6" data-testid="par-rule-form">
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="par-product">Product</Label>
            <select id="par-product" className="h-9 w-full rounded-md border bg-transparent px-3 text-sm"
              value={productId} onChange={(e) => setProductId(e.target.value)}>
              <option value="">Choose a product</option>
              {active.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="par-place">Place</Label>
            <select id="par-place" className="h-9 w-full rounded-md border bg-transparent px-3 text-sm"
              value={placeId} onChange={(e) => setPlaceId(e.target.value)}>
              <option value="">Every place</option>
              {places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="par-day">Day</Label>
            <select id="par-day" className="h-9 w-full rounded-md border bg-transparent px-3 text-sm"
              value={weekday} onChange={(e) => setWeekday(e.target.value)}>
              <option value="">Every day</option>
              {WEEKDAYS.map((d, i) => <option key={d} value={i + 1}>{d}</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="par-level">Par</Label>
            <Input id="par-level" type="number" min="0" step="any" value={par} onChange={(e) => setPar(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="par-point">Reorder at</Label>
            <Input id="par-point" type="number" min="0" step="any" value={point} onChange={(e) => setPoint(e.target.value)} />
          </div>
          <div className="sm:col-span-6 flex items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">
              {productId && placeId === "" && weekday === ""
                ? "Every place and every day is the product's own par. Change it on the product."
                : "In the product's stock unit. Reorder at must not be above the par."}
            </p>
            <Button onClick={() => void add()} disabled={!valid || busy}>Add par level</Button>
          </div>
        </div>
      )}

      {sorted.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="no-par-rules">
          No exceptions yet. Every product uses its own par.
        </p>
      ) : (
        <Table aria-label="Par levels by place and day">
          <TableHeader>
            <TableRow>
              <TableHead>Product</TableHead>
              <TableHead>Place</TableHead>
              <TableHead>Day</TableHead>
              <TableHead className="text-right">Par</TableHead>
              <TableHead className="text-right">Reorder at</TableHead>
              <TableHead className="text-right">Own par</TableHead>
              {canWrite && <TableHead />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {sorted.map((r) => {
              const p = name.get(r.productId);
              return (
                <TableRow key={r.id} data-testid="par-rule">
                  <TableCell className="font-medium">{p?.name ?? "Unknown product"}</TableCell>
                  <TableCell>{r.locationId ? placeName.get(r.locationId) ?? "A place" : "Every place"}</TableCell>
                  <TableCell>{r.weekday ? WEEKDAYS[r.weekday - 1] : "Every day"}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.parLevel}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.reorderPoint ?? "—"}</TableCell>
                  <TableCell className="text-right tabular-nums text-muted-foreground">{p?.parLevel ?? "—"}</TableCell>
                  {canWrite && (
                    <TableCell className="text-right">
                      <Button size="sm" variant="ghost" onClick={() => void remove(r.id)}>
                        <Trash2 className="size-4" />
                        <span className="sr-only">Remove this par level</span>
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
