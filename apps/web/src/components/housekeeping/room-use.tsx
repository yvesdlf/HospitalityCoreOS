// Room use (HSK-012, 0302): minibar, linen and extra amenities logged on a
// room, and the step that posts them to stock. A finished clean logs the
// room type's standard amenities by itself. Posting needs Inventory write,
// so an attendant can say what a room used without stock rights.
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusChip } from "@/components/shared/status-chip";
import { useOrgId } from "@/hooks/use-org-id";
import { venueToday } from "@/lib/today";
import { fetchProducts, fetchRoomUse, logRoomUse, postRoomUse, type RoomUseCategory, type RoomUseRow } from "@/data/repository";

const LABEL: Record<RoomUseCategory, string> = { MINIBAR: "Minibar", LINEN: "Linen", AMENITY: "Amenity" };

export function LogRoomUseButton({ roomId, roomNumber, onDone }: { roomId: string; roomNumber: string; onDone?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)} aria-label={`Log minibar or linen for room ${roomNumber}`}>Log use</Button>
      {open && <LogRoomUseDialog roomId={roomId} roomNumber={roomNumber} onClose={() => setOpen(false)} onDone={onDone} />}
    </>
  );
}

function LogRoomUseDialog({ roomId, roomNumber, onClose, onDone }: {
  roomId: string; roomNumber: string; onClose: () => void; onDone?: () => void;
}) {
  const [products, setProducts] = useState<{ id: string; name: string }[]>([]);
  const [category, setCategory] = useState<RoomUseCategory>("MINIBAR");
  const [productId, setProductId] = useState("");
  const [qty, setQty] = useState("1");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    void fetchProducts().then((ps) => setProducts(ps.map((p) => ({ id: p.id, name: p.name })))).catch(() => setProducts([]));
  }, []);
  const n = Number(qty);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Room {roomNumber}: what was used</DialogTitle>
          <DialogDescription>
            Minibar items and extra amenities come off the shelf when Inventory posts them. Linen is counted for the
            laundry and not taken off stock. The standard amenities for a clean are logged when it is marked done.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="flex gap-4 text-sm" role="radiogroup" aria-label="What kind">
            {(["MINIBAR", "LINEN", "AMENITY"] as RoomUseCategory[]).map((c) => (
              <label key={c} className="flex items-center gap-1">
                <input type="radio" checked={category === c} onChange={() => setCategory(c)} />{LABEL[c]}
              </label>
            ))}
          </div>
          <div>
            <Label htmlFor="ru-product">Item</Label>
            <select id="ru-product" className="h-9 w-full rounded-md border bg-background px-2 text-sm" value={productId}
              onChange={(e) => setProductId(e.target.value)}>
              <option value="">Choose…</option>
              {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div>
            <Label htmlFor="ru-qty">How many</Label>
            <Input id="ru-qty" type="number" min={0} step="any" className="w-28" value={qty} onChange={(e) => setQty(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={saving || !productId || !(n > 0)} onClick={async () => {
            setSaving(true);
            try {
              await logRoomUse({ roomId, productId, category, quantity: n });
              toast.success(`Logged for room ${roomNumber}`); onClose(); onDone?.();
            } catch (e) { toast.error(e instanceof Error ? e.message : "Refused"); } finally { setSaving(false); }
          }}>Log it</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Amenities tab: the last week's room use, and the posting step. */
export function RoomUsePanel({ rooms }: { rooms: { roomId: string; roomNumber: string }[] }) {
  const orgId = useOrgId();
  const org = orgId ? { id: orgId } : null;
  const [rows, setRows] = useState<RoomUseRow[]>([]);
  const [posting, setPosting] = useState(false);
  const since = useMemo(() => {
    const d = new Date(`${venueToday()}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 7); return d.toISOString().slice(0, 10);
  }, []);
  async function load() {
    try { setRows(await fetchRoomUse(since)); } catch (e) { toast.error(e instanceof Error ? e.message : "Could not load room use"); }
  }
  useEffect(() => { void load(); }, []);
  const roomNo = (id: string) => rooms.find((r) => r.roomId === id)?.roomNumber ?? "?";
  const waiting = rows.filter((r) => !r.posted && r.category !== "LINEN").length;

  return (
    <div className="mt-6 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium">Room use, last seven days</h3>
        <Button size="sm" variant="outline" disabled={!org || posting || waiting === 0} onClick={async () => {
          setPosting(true);
          try { const n = await postRoomUse(org!.id); toast.success(`${n} line${n === 1 ? "" : "s"} taken off stock`); await load(); }
          catch (e) { toast.error(e instanceof Error ? e.message : "Refused"); } finally { setPosting(false); }
        }}>Take {waiting} off stock</Button>
      </div>
      <p className="text-xs text-muted-foreground">Taking room use off stock needs Inventory edit rights. It is costed at today's price for each product.</p>
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">Nothing logged this week.</p> : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader><TableRow>
              <TableHead>Day</TableHead><TableHead>Room</TableHead><TableHead>Kind</TableHead><TableHead>Item</TableHead>
              <TableHead className="text-right">Qty</TableHead><TableHead>By</TableHead><TableHead>Stock</TableHead><TableHead />
            </TableRow></TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="text-xs">{r.usedOn}</TableCell>
                  <TableCell className="text-sm">{roomNo(r.roomId)}</TableCell>
                  <TableCell className="text-xs">{LABEL[r.category]}{r.correctsId ? " (correction)" : ""}</TableCell>
                  <TableCell className="text-sm">{r.productName}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.quantity} {r.unit ?? ""}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{r.recordedByEmail ?? "on finishing the clean"}</TableCell>
                  <TableCell>
                    {r.category === "LINEN" ? <span className="text-xs text-muted-foreground">laundry</span>
                      : r.posted ? <StatusChip tone="success">taken off</StatusChip> : <StatusChip tone="neutral">waiting</StatusChip>}
                  </TableCell>
                  <TableCell>
                    {r.quantity > 0 && (
                      <Button size="sm" variant="ghost" onClick={async () => {
                        const v = window.prompt(`How many of the ${r.quantity} were logged by mistake?`, String(r.quantity));
                        if (v === null) return;
                        const n = Number(v);
                        if (!(n > 0)) return;
                        try { await logRoomUse({ roomId: r.roomId, productId: r.productId, category: r.category, quantity: -n, correctsId: r.id }); await load(); }
                        catch (e) { toast.error(e instanceof Error ? e.message : "Refused"); }
                      }}>Correct</Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
