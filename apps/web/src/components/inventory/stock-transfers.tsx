// ---------------------------------------------------------------------------
// Transfers that take time: asked for, approved, sent, received (INV-005)
// ---------------------------------------------------------------------------
// Every rule is the database's (0234): nobody approves their own request, a
// changed amount needs approving again, nothing leaves before approval, and a
// short delivery says what happened. The buttons offered are only the next
// steps a transfer's state allows, and a refusal is shown in the database's
// own words.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, Truck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/empty-state";
import { useCanWriteSection } from "@/stores/access-store";
import { useProductStore } from "@/stores/product-store";
import { useAuthStore } from "@/stores/auth-store";
import { fetchStockPlaces, fetchStockByPlace, type StockPlace, type StockAtPlace } from "@/data/repository";
import {
  fetchStockTransfers, requestTransfer, decideTransfer, changeTransferQty, sendTransfer,
  receiveTransfer, cancelTransfer, type StockTransfer, type TransferStatus,
} from "@/data/stock-transfers";

const LABEL: Record<TransferStatus, string> = {
  REQUESTED: "Waiting for approval",
  APPROVED: "Approved, not sent",
  IN_TRANSIT: "On its way",
  RECEIVED: "Received",
  REJECTED: "Turned down",
  CANCELLED: "Cancelled",
};

function said(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err);
  return text.replace(/^\w+(\([^)]*\))? failed: /, "");
}

type Action = "approve" | "reject" | "change" | "send" | "receive" | "cancel";

export function StockTransfers() {
  const canWrite = useCanWriteSection("INVENTORY");
  const me = useAuthStore((s) => s.session?.user?.email ?? "").toLowerCase();
  const [list, setList] = useState<StockTransfer[]>([]);
  const [places, setPlaces] = useState<StockPlace[]>([]);
  const [held, setHeld] = useState<StockAtPlace[]>([]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [product, setProduct] = useState("");
  const [qty, setQty] = useState("");
  const [note, setNote] = useState("");
  const [acting, setActing] = useState<{ id: string; action: Action } | null>(null);
  const [actQty, setActQty] = useState("");
  const [actNote, setActNote] = useState("");

  const load = useCallback(async () => {
    try {
      const [l, p, h] = await Promise.all([fetchStockTransfers(), fetchStockPlaces(), fetchStockByPlace()]);
      setList(l); setPlaces(p); setHeld(h);
    } catch (err) {
      toast.error("Could not load transfers", { description: said(err) });
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  // A transfer relocates, it does not convert: it posts in the unit the
  // ledger already holds the product in, as 0096's one-step transfer does.
  const products = useProductStore((s) => s.products);
  const unitOf = useCallback((id: string) => {
    const p = products.find((x) => x.id === id);
    return p?.stockUnit ?? p?.packing?.totalUnit ?? p?.packing?.packUnit ?? "";
  }, [products]);
  const here = useMemo(() => held.filter((r) => r.locationId === from && r.onHand > 0)
    .map((r) => ({ ...r, unit: unitOf(r.productId) })), [held, from, unitOf]);
  const chosen = here.find((r) => r.productId === product && r.unit);

  async function run(work: () => Promise<unknown>, done: string) {
    try {
      await work();
      toast.success(done);
      setActing(null); setActQty(""); setActNote("");
      await load();
    } catch (err) {
      toast.error("Not done", { description: said(err) });
    }
  }

  function start(t: StockTransfer, action: Action) {
    setActing({ id: t.id, action });
    setActQty(action === "receive" || action === "change" ? String(t.quantity) : "");
    setActNote("");
  }

  const open = list.filter((t) => ["REQUESTED", "APPROVED", "IN_TRANSIT"].includes(t.status));
  const closed = list.filter((t) => !open.includes(t));

  return (
    <div className="space-y-6">
      {canWrite && (
        <form
          className="grid gap-3 rounded-lg border p-3 sm:grid-cols-6"
          onSubmit={(e) => {
            e.preventDefault();
            if (!chosen) return;
            void run(() => requestTransfer({ productId: product, fromId: from, toId: to, quantity: Number(qty), unit: chosen.unit, note: note.trim() || null }), "Transfer requested")
              .then(() => { setQty(""); setNote(""); });
          }}
        >
          <div className="space-y-1">
            <Label htmlFor="tr-from">From</Label>
            <select id="tr-from" className="h-9 w-full rounded-md border bg-transparent px-2 text-sm" value={from}
              onChange={(e) => { setFrom(e.target.value); setProduct(""); }}>
              <option value="">Choose…</option>
              {places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="tr-product">Product held there</Label>
            <select id="tr-product" className="h-9 w-full rounded-md border bg-transparent px-2 text-sm" value={product}
              onChange={(e) => setProduct(e.target.value)} disabled={!from}>
              <option value="">Choose…</option>
              {here.map((r) => <option key={r.productId} value={r.productId}>{r.productName} ({r.onHand} {r.unit})</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="tr-to">To</Label>
            <select id="tr-to" className="h-9 w-full rounded-md border bg-transparent px-2 text-sm" value={to} onChange={(e) => setTo(e.target.value)}>
              <option value="">Choose…</option>
              {places.filter((p) => p.id !== from).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="tr-qty">Amount{chosen ? ` (${chosen.unit})` : ""}</Label>
            <Input id="tr-qty" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} />
          </div>
          <div className="flex items-end">
            <Button type="submit" className="w-full" disabled={!chosen || !to || !(Number(qty) > 0)}>Request</Button>
          </div>
          <div className="space-y-1 sm:col-span-6">
            <Label htmlFor="tr-note">Note</Label>
            <Input id="tr-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="what it is for (optional)" />
          </div>
        </form>
      )}

      {open.length === 0 ? (
        <EmptyState icon={Truck} title="Nothing waiting or on its way">
          A transfer between sites is asked for, approved by somebody else, sent, and counted in at the
          other end. While it is on its way it is in neither place, and this list says so.
        </EmptyState>
      ) : (
        <ul className="space-y-2" aria-label="Open transfers">
          {open.map((t) => (
            <li key={t.id} className="rounded-lg border p-3" data-testid="transfer">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Badge variant="secondary">{LABEL[t.status]}</Badge>
                <span className="font-medium">{t.productName}</span>
                <span className="tabular-nums">{t.quantity} {t.unit}</span>
                <span className="text-muted-foreground">{t.fromName}</span>
                <ArrowRight className="size-4" aria-label="to" />
                <span className="text-muted-foreground">{t.toName}</span>
                <span className="text-xs text-muted-foreground">asked by {t.requestedBy ?? "unknown"}</span>
                {t.note && <span className="text-xs text-muted-foreground">({t.note})</span>}
              </div>
              {canWrite && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {t.status === "REQUESTED" && (t.requestedBy?.toLowerCase() === me ? (
                    <span className="text-xs text-muted-foreground">Somebody else approves your request.</span>
                  ) : (
                    <>
                      <Button size="sm" onClick={() => void run(() => decideTransfer(t.id, true, null), "Approved")}>Approve</Button>
                      <Button size="sm" variant="outline" onClick={() => start(t, "reject")}>Turn down</Button>
                    </>
                  ))}
                  {(t.status === "REQUESTED" || t.status === "APPROVED") && (
                    <>
                      <Button size="sm" variant="outline" onClick={() => start(t, "change")}>Change amount</Button>
                      <Button size="sm" variant="ghost" onClick={() => start(t, "cancel")}>Cancel</Button>
                    </>
                  )}
                  {t.status === "APPROVED" && <Button size="sm" onClick={() => void run(() => sendTransfer(t.id), "Sent: on its way")}>Send</Button>}
                  {t.status === "IN_TRANSIT" && <Button size="sm" onClick={() => start(t, "receive")}>Receive</Button>}
                </div>
              )}
              {acting?.id === t.id && (
                <form className="mt-2 flex flex-wrap items-end gap-2" onSubmit={(e) => {
                  e.preventDefault();
                  const q = Number(actQty);
                  const n = actNote.trim();
                  const a = acting.action;
                  if (a === "reject") void run(() => decideTransfer(t.id, false, n), "Turned down");
                  if (a === "change") void run(() => changeTransferQty(t.id, q, n), "Amount changed: it needs approving again");
                  if (a === "cancel") void run(() => cancelTransfer(t.id, n), "Cancelled");
                  if (a === "receive") void run(() => receiveTransfer(t.id, q, n || null), "Received");
                }}>
                  {(acting.action === "change" || acting.action === "receive") && (
                    <div className="space-y-1">
                      <Label htmlFor={`tr-q-${t.id}`}>{acting.action === "receive" ? `Arrived (${t.unit})` : `New amount (${t.unit})`}</Label>
                      <Input id={`tr-q-${t.id}`} className="w-28" inputMode="decimal" value={actQty} onChange={(e) => setActQty(e.target.value)} />
                    </div>
                  )}
                  <div className="space-y-1">
                    <Label htmlFor={`tr-n-${t.id}`}>{acting.action === "receive" ? "If short, what happened" : "Why"}</Label>
                    <Input id={`tr-n-${t.id}`} className="w-64" value={actNote} onChange={(e) => setActNote(e.target.value)} />
                  </div>
                  <Button type="submit" size="sm">Confirm</Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setActing(null)}>Back</Button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}

      {closed.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm text-muted-foreground">Finished transfers ({closed.length})</summary>
          <ul className="mt-2 space-y-1 text-sm">
            {closed.map((t) => (
              <li key={t.id} className="text-muted-foreground">
                {LABEL[t.status]}: {t.productName}, {t.status === "RECEIVED" ? `${t.receivedQty} of ${t.quantity}` : t.quantity} {t.unit}, {t.fromName} to {t.toName}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
