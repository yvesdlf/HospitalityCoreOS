import { describe, expect, it } from "vitest";
import { allergenLine, applyEvents, emptyBoard, waitingMinutes, type KdsEvent, type KdsItemIn } from "./kds-events";

const item = (itemId: string, over: Partial<KdsItemIn> = {}): KdsItemIn => ({
  itemId, name: "Ceviche", recipeId: null, qty: 1, modifiers: [], allergens: ["Fish"], note: null, course: 1, ...over,
});
const placed: KdsEvent = { type: "ORDER_PLACED", id: "e1", seq: 1, at: "2026-12-15T19:00:00Z", orderId: "o1", table: "12", covers: 2,
  items: [item("i1"), item("i2", { name: "Steak", allergens: null })] };
const fire = (id: string, seq: number, itemId: string): KdsEvent => ({ type: "ITEM_FIRED", id, seq, at: "2026-12-15T19:05:00Z", orderId: "o1", itemId });
const bump = (id: string, seq: number, itemId: string): KdsEvent => ({ type: "ITEM_BUMPED", id, seq, at: "2026-12-15T19:15:00Z", orderId: "o1", itemId, station: "hot" });

describe("the board converges whatever order events arrive in", () => {
  it("out of order and in order give the same ticket", () => {
    const events = [placed, fire("e2", 2, "i1"), bump("e3", 3, "i1")];
    const a = applyEvents(emptyBoard(), events);
    const b = applyEvents(emptyBoard(), [...events].reverse());
    expect(b.tickets.get("o1")).toEqual(a.tickets.get("o1"));
    expect(a.tickets.get("o1")!.items[0].state).toBe("READY");
  });

  it("a resent event is a no-op", () => {
    const once = applyEvents(emptyBoard(), [placed, fire("e2", 2, "i1")]);
    const twice = applyEvents(once, [fire("e2", 2, "i1")]);
    expect(twice.rejected).toHaveLength(0);
    expect(twice.tickets.get("o1")!.items[0].firedAt).toBe("2026-12-15T19:05:00Z");
  });

  it("an event for an order not yet placed is held back as rejected, with why", () => {
    const b = applyEvents(emptyBoard(), [fire("e2", 2, "i1")]);
    expect(b.rejected[0].why).toContain("ORDER_PLACED has not arrived");
    // and is not marked seen, so it applies once the order arrives
    const later = applyEvents(b, [placed, fire("e2", 2, "i1")]);
    expect(later.tickets.get("o1")!.items[0].state).toBe("FIRED");
  });

  it("does not change the board it was given", () => {
    const a = applyEvents(emptyBoard(), [placed]);
    applyEvents(a, [fire("e2", 2, "i1")]);
    expect(a.tickets.get("o1")!.items[0].state).toBe("WAITING");
  });
});

describe("what may happen to an item", () => {
  it("is not marked ready before it is fired", () => {
    const b = applyEvents(emptyBoard(), [placed, bump("e3", 3, "i1")]);
    expect(b.rejected[0].why).toBe("cannot mark ready an item that is waiting");
  });

  it("a recall puts a ready item back on the screen", () => {
    const b = applyEvents(emptyBoard(), [placed, fire("e2", 2, "i1"), bump("e3", 3, "i1"),
      { type: "ITEM_RECALLED", id: "e4", seq: 4, at: "2026-12-15T19:16:00Z", orderId: "o1", itemId: "i1" }]);
    expect(b.tickets.get("o1")!.items[0]).toMatchObject({ state: "FIRED", readyAt: null });
  });

  it("a void after firing is kept and marked, because it may be in the pan", () => {
    const b = applyEvents(emptyBoard(), [placed, fire("e2", 2, "i1"),
      { type: "ITEM_VOIDED", id: "e5", seq: 5, at: "2026-12-15T19:07:00Z", orderId: "o1", itemId: "i1", reason: "guest left" },
      { type: "ITEM_VOIDED", id: "e6", seq: 6, at: "2026-12-15T19:07:00Z", orderId: "o1", itemId: "i2", reason: null }]);
    const [i1, i2] = b.tickets.get("o1")!.items;
    expect(i1).toMatchObject({ state: "VOIDED", voidedAfterFire: true, voidReason: "guest left" });
    expect(i2).toMatchObject({ state: "VOIDED", voidedAfterFire: false });
    expect(b.tickets.get("o1")!.items).toHaveLength(2);
  });

  it("an order with the same item twice is refused rather than guessed at", () => {
    const b = applyEvents(emptyBoard(), [{ ...placed, items: [item("i1"), item("i1")] }]);
    expect(b.rejected[0].why).toContain("appears twice");
    expect(b.tickets.size).toBe(0);
  });
});

describe("allergens are written out, and silence is not a claim", () => {
  it("names them", () => expect(allergenLine(item("i1", { allergens: ["Fish", "Celery"] }))).toBe("Contains: Fish, Celery"));
  it("says when the POS sent none", () => expect(allergenLine(item("i1", { allergens: null }))).toBe("Allergens not sent: ask front of house"));
  it("an empty list is the POS's declaration, labelled as such", () =>
    expect(allergenLine(item("i1", { allergens: [] }))).toBe("No allergens declared by the POS"));
});

it("counts how long a fired item has waited", () => {
  const b = applyEvents(emptyBoard(), [placed, fire("e2", 2, "i1")]);
  expect(waitingMinutes(b.tickets.get("o1")!.items[0], "2026-12-15T19:17:00Z")).toBe(12);
  expect(waitingMinutes(b.tickets.get("o1")!.items[1], "2026-12-15T19:17:00Z")).toBeNull();
});
