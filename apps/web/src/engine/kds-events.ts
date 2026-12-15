// ---------------------------------------------------------------------------
// PRO-005: the events a kitchen display is driven by
// ---------------------------------------------------------------------------
// There is no kitchen display yet, and there will not be one until a POS
// sends orders (ticket: "no UI until POS feed"). What is fixed now is the
// contract, so the POS adapter (integrations, INT-*) and a future screen are
// written against the same thing and can be tested apart.
//
// Decisions in the shape:
//   - Events, not state. A POS resends, reorders and duplicates; a screen
//     that applies events by id and sequence converges on the same ticket
//     whatever order they arrive in, and a duplicate is a no-op.
//   - Allergens travel on the item as written names (1169/2011; AGENTS.md 8):
//     a kitchen display is where a cook learns the table is coeliac, and a
//     code or an icon is not enough. An item whose allergens the POS did not
//     state says so ("allergens not sent"), which is not "none".
//   - A void after the item was fired is kept and shown struck through, not
//     removed: the cook may already have it in the pan, and the waste is real.
//   - A recall puts a bumped item back on the screen; it is not an edit.
// ---------------------------------------------------------------------------

export type KdsEvent =
  | { type: "ORDER_PLACED"; id: string; seq: number; at: string; orderId: string; table: string | null; covers: number | null;
      items: KdsItemIn[] }
  | { type: "ITEM_FIRED"; id: string; seq: number; at: string; orderId: string; itemId: string }
  | { type: "ITEM_BUMPED"; id: string; seq: number; at: string; orderId: string; itemId: string; station: string | null }
  | { type: "ITEM_RECALLED"; id: string; seq: number; at: string; orderId: string; itemId: string }
  | { type: "ITEM_VOIDED"; id: string; seq: number; at: string; orderId: string; itemId: string; reason: string | null }
  | { type: "ORDER_SERVED"; id: string; seq: number; at: string; orderId: string };

export interface KdsItemIn {
  itemId: string;
  /** The dish as the POS knows it; mapped to a recipe by the POS adapter. */
  name: string;
  recipeId: string | null;
  qty: number;
  modifiers: string[];
  /** Written allergen names, or null when the POS sent none. */
  allergens: string[] | null;
  note: string | null;
  /** Courses fire in order; null when the POS does not say. */
  course: number | null;
}

export type ItemState = "WAITING" | "FIRED" | "READY" | "VOIDED";

export interface KdsItem extends KdsItemIn {
  state: ItemState;
  firedAt: string | null;
  readyAt: string | null;
  voidedAt: string | null;
  voidReason: string | null;
  /** Voided after it was fired: shown struck through, it may be in the pan. */
  voidedAfterFire: boolean;
}

export interface KdsTicket {
  orderId: string;
  table: string | null;
  covers: number | null;
  placedAt: string;
  servedAt: string | null;
  items: KdsItem[];
}

export interface KdsBoard {
  tickets: Map<string, KdsTicket>;
  /** Event ids already applied, so a resend is a no-op. */
  seen: Set<string>;
  /** Events that could not be applied, with why, for the adapter's log. */
  rejected: { event: KdsEvent; why: string }[];
}

export function emptyBoard(): KdsBoard {
  return { tickets: new Map(), seen: new Set(), rejected: [] };
}

/** Allergens for the screen: the written names, or a plain statement that none were sent. */
export function allergenLine(item: KdsItemIn): string {
  if (item.allergens === null) return "Allergens not sent: ask front of house";
  if (item.allergens.length === 0) return "No allergens declared by the POS";
  return `Contains: ${item.allergens.join(", ")}`;
}

/**
 * Apply events in sequence order, whatever order they arrived in. Pure: the
 * same events give the same board.
 */
export function applyEvents(board: KdsBoard, events: KdsEvent[]): KdsBoard {
  const next: KdsBoard = {
    tickets: new Map([...board.tickets].map(([k, t]) => [k, { ...t, items: t.items.map((i) => ({ ...i })) }])),
    seen: new Set(board.seen),
    rejected: [...board.rejected],
  };
  const sorted = [...events].sort((a, b) => a.seq - b.seq || a.id.localeCompare(b.id));
  for (const e of sorted) {
    if (next.seen.has(e.id)) continue;
    const why = applyOne(next, e);
    if (why) next.rejected.push({ event: e, why });
    else next.seen.add(e.id);
  }
  return next;
}

function applyOne(b: KdsBoard, e: KdsEvent): string | null {
  if (e.type === "ORDER_PLACED") {
    if (b.tickets.has(e.orderId)) return "order already placed";
    const ids = new Set<string>();
    for (const i of e.items) {
      if (ids.has(i.itemId)) return `item ${i.itemId} appears twice`;
      ids.add(i.itemId);
      if (!(i.qty > 0)) return `item ${i.itemId} has no quantity`;
    }
    b.tickets.set(e.orderId, {
      orderId: e.orderId, table: e.table, covers: e.covers, placedAt: e.at, servedAt: null,
      items: e.items.map((i) => ({ ...i, state: "WAITING", firedAt: null, readyAt: null, voidedAt: null, voidReason: null, voidedAfterFire: false })),
    });
    return null;
  }
  const t = b.tickets.get(e.orderId);
  if (!t) return "no such order (yet): its ORDER_PLACED has not arrived";
  if (e.type === "ORDER_SERVED") {
    if (t.servedAt) return "already served";
    t.servedAt = e.at;
    return null;
  }
  const item = t.items.find((i) => i.itemId === e.itemId);
  if (!item) return `no item ${e.itemId} on order ${e.orderId}`;
  switch (e.type) {
    case "ITEM_FIRED":
      if (item.state !== "WAITING") return `cannot fire an item that is ${item.state.toLowerCase()}`;
      item.state = "FIRED"; item.firedAt = e.at;
      return null;
    case "ITEM_BUMPED":
      if (item.state !== "FIRED") return `cannot mark ready an item that is ${item.state.toLowerCase()}`;
      item.state = "READY"; item.readyAt = e.at;
      return null;
    case "ITEM_RECALLED":
      if (item.state !== "READY") return `cannot recall an item that is ${item.state.toLowerCase()}`;
      item.state = "FIRED"; item.readyAt = null;
      return null;
    case "ITEM_VOIDED":
      if (item.state === "VOIDED") return "already voided";
      item.voidedAfterFire = item.state !== "WAITING";
      item.state = "VOIDED"; item.voidedAt = e.at; item.voidReason = e.reason;
      return null;
  }
}

/** Minutes since an item was fired and still not ready: the screen's urgency. */
export function waitingMinutes(item: KdsItem, now: string): number | null {
  if (item.state !== "FIRED" || !item.firedAt) return null;
  return Math.max(0, (Date.parse(now) - Date.parse(item.firedAt)) / 60000);
}
