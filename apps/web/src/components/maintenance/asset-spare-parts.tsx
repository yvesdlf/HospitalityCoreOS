// ---------------------------------------------------------------------------
// An asset's spare parts: what is on the shelf, and ordering more (AST-009)
// ---------------------------------------------------------------------------
// A part is an ordinary product, so ordering it is an ordinary draft
// requisition: it is approved like any other spend, by somebody else.
// Stock is shown only to a reader of Inventory (0242), and where it is not
// shown nothing is called short.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  fetchPartCandidates, fetchPartPrices, fetchSpareParts, linkSparePart, unlinkSparePart, type SparePart,
} from "@/data/asset-parts";
import { createRequisition } from "@/data/purchasing";

const SELECT = "h-9 rounded-md border bg-transparent px-2 text-sm";

export function AssetSpareParts({ assetId, assetName, assetCode }: { assetId: string; assetName: string; assetCode: string }) {
  const [parts, setParts] = useState<SparePart[]>([]);
  const [candidates, setCandidates] = useState<{ id: string; name: string }[]>([]);
  const [productId, setProductId] = useState("");
  const [min, setMin] = useState("");
  const [busy, setBusy] = useState(false);
  const [ordered, setOrdered] = useState<{ id: string; reference: string } | null>(null);

  const load = useCallback(async () => {
    try { setParts(await fetchSpareParts(assetId)); } catch (e) { toast.error((e as Error).message); }
  }, [assetId]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { fetchPartCandidates().then(setCandidates).catch(() => setCandidates([])); }, []);

  const short = parts.filter((p) => p.toOrder !== null && p.toOrder > 0);

  async function act(f: () => Promise<void>, ok: string) {
    setBusy(true);
    try { await f(); toast.success(ok); await load(); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  }

  async function reorder() {
    const prices = await fetchPartPrices(short.map((p) => p.productId));
    const req = await createRequisition({
      unitCode: "MNT",
      businessUnitId: null,
      neededBy: null,
      justification: `Spare parts for ${assetName} (${assetCode}), back to the minimum on the shelf`,
      lines: short.map((p, i) => ({
        productId: p.productId, description: null, quantity: p.toOrder!, unit: p.unit ?? "ea",
        estimatedUnitPrice: prices.get(p.productId) ?? "0", suggestedSupplierId: null, lineNumber: i + 1,
      })),
    });
    setOrdered({ id: req.id, reference: req.reference });
  }

  return (
    <section aria-labelledby="spare-parts" className="space-y-3 rounded-lg border p-4">
      <h2 id="spare-parts" className="font-medium">Spare parts</h2>
      {parts.length === 0 ? (
        <p className="text-sm text-muted-foreground">No parts linked yet.</p>
      ) : (
        <ul className="divide-y text-sm">
          {parts.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 py-1.5" data-part={p.productName}>
              <span className="font-medium">{p.productName}</span>
              <span className="text-muted-foreground">
                {p.onHand === null ? "stock not shown to you" : `${p.onHand} ${p.unit ?? ""} on hand`}
                {p.minQty !== null && `, keep ${p.minQty}`}
                {p.toOrder !== null && p.toOrder > 0 && <strong className="ml-1 text-status-warning">order {p.toOrder}</strong>}
              </span>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => void act(() => unlinkSparePart(p.id), "Unlinked")}>
                <Trash2 className="size-4" aria-hidden="true" /><span className="sr-only">Unlink {p.productName}</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => {
        e.preventDefault();
        void act(async () => { await linkSparePart(assetId, productId, min.trim() === "" ? null : Number(min)); setProductId(""); setMin(""); }, "Part linked");
      }}>
        <div className="space-y-1">
          <Label htmlFor="part-product">Part</Label>
          <select id="part-product" className={SELECT} value={productId} onChange={(e) => setProductId(e.target.value)}>
            <option value="">Choose a product…</option>
            {candidates.filter((c) => !parts.some((p) => p.productId === c.id)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="part-min">Keep on the shelf</Label>
          <Input id="part-min" className="w-24" inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} />
        </div>
        <Button size="sm" variant="outline" type="submit" disabled={busy || productId === ""}>Link part</Button>
      </form>
      {short.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" disabled={busy} onClick={() => void act(reorder, "Draft requisition created")}>
            Order {short.length} short {short.length === 1 ? "part" : "parts"}
          </Button>
          <span className="text-xs text-muted-foreground">A draft requisition, approved like any other spend.</span>
        </div>
      )}
      {ordered && (
        <p className="text-sm">Draft <Link className="underline" to="/purchasing">{ordered.reference}</Link> created. Submit it from Purchasing.</p>
      )}
    </section>
  );
}
