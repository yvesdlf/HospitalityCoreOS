import { describe, expect, it } from "vitest";
import { orderMyDay, type MyDayItem } from "./my-day";

const item = (title: string, state: string, dueAt: string | null, kind: MyDayItem["kind"] = "HACCP"): MyDayItem =>
  ({ kind, ref: title, title, detail: null, dueAt, state });

describe("the order of my day", () => {
  it("puts what is late first, of any kind, then the soonest, then what has no time", () => {
    const out = orderMyDay([
      item("Prep", "OPEN", null, "PREP"),
      item("Fridge at 14:00", "DUE", "2026-12-15T14:00:00Z"),
      item("Induction item", "OVERDUE", null, "TASK"),
      item("Fridge at 10:00", "DUE", "2026-12-15T10:00:00Z"),
      item("Missed probe check", "MISSED", "2026-12-15T08:00:00Z"),
      item("Bin store", "REJECTED", null, "CLEANING"),
    ]).map((i) => i.title);
    expect(out).toEqual(["Missed probe check", "Bin store", "Induction item", "Fridge at 10:00", "Fridge at 14:00", "Prep"]);
  });

  it("does not change the list it was given", () => {
    const given = [item("B", "DUE", null), item("A", "DUE", null)];
    orderMyDay(given);
    expect(given.map((i) => i.title)).toEqual(["B", "A"]);
  });
  it("puts the briefing first, ahead even of what is late", () => {
    const late = { kind: "HACCP" as const, ref: "h", title: "Fridge", detail: null, dueAt: null, state: "MISSED" };
    const brief = { kind: "BRIEFING" as const, ref: "b", title: "Briefing", detail: "Specials: soup", dueAt: null, state: "OPEN" };
    expect(orderMyDay([late, brief]).map((i) => i.ref)).toEqual(["b", "h"]);
  });
});
