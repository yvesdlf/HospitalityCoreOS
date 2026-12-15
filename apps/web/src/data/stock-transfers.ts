// INV-005: transfers between places that take time (0234).
import { requireSupabase } from "@/lib/supabase";
import { fail } from "./_shared";

export type TransferStatus = "REQUESTED" | "APPROVED" | "REJECTED" | "IN_TRANSIT" | "RECEIVED" | "CANCELLED";

export interface StockTransfer {
  id: string;
  productId: string;
  productName: string;
  fromName: string;
  toName: string;
  quantity: number;
  unit: string;
  receivedQty: number | null;
  status: TransferStatus;
  note: string | null;
  requestedBy: string | null;
  requestedAt: string;
  decidedBy: string | null;
  sentAt: string | null;
  receivedAt: string | null;
}

export async function fetchStockTransfers(): Promise<StockTransfer[]> {
  const { data, error } = await requireSupabase()
    .from("stock_transfers")
    .select("*, products(name), from_loc:locations!stock_transfers_from_location_id_fkey(name), to_loc:locations!stock_transfers_to_location_id_fkey(name)")
    .order("requested_at", { ascending: false })
    .limit(200);
  if (error) fail("fetchStockTransfers", error);
  return ((data ?? []) as any[]).map((r) => ({
    id: r.id,
    productId: r.product_id,
    productName: r.products?.name ?? "",
    fromName: r.from_loc?.name ?? "",
    toName: r.to_loc?.name ?? "",
    quantity: Number(r.quantity),
    unit: r.unit,
    receivedQty: r.received_qty === null ? null : Number(r.received_qty),
    status: r.status,
    note: r.note ?? null,
    requestedBy: r.requested_by_email ?? null,
    requestedAt: r.requested_at,
    decidedBy: r.decided_by_email ?? null,
    sentAt: r.sent_at ?? null,
    receivedAt: r.received_at ?? null,
  }));
}

async function call(fn: string, args: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await requireSupabase().rpc(fn, args);
  if (error) fail(fn, error);
  return data;
}

export const requestTransfer = (i: { productId: string; fromId: string; toId: string; quantity: number; unit: string; note: string | null }) =>
  call("request_stock_transfer", { p_product: i.productId, p_from: i.fromId, p_to: i.toId, p_quantity: i.quantity, p_unit: i.unit, p_note: i.note });
export const decideTransfer = (id: string, approve: boolean, note: string | null) =>
  call("decide_stock_transfer", { p_id: id, p_approve: approve, p_note: note });
export const changeTransferQty = (id: string, quantity: number, reason: string) =>
  call("change_stock_transfer_qty", { p_id: id, p_quantity: quantity, p_reason: reason });
export const sendTransfer = (id: string) => call("send_stock_transfer", { p_id: id });
export const receiveTransfer = (id: string, received: number, note: string | null) =>
  call("receive_stock_transfer", { p_id: id, p_received: received, p_note: note });
export const cancelTransfer = (id: string, note: string) => call("cancel_stock_transfer", { p_id: id, p_note: note });
