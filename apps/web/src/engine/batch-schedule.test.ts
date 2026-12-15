import { describe, expect, it } from "vitest";
import { addDays, scheduleBatches, type PrepToSchedule } from "./batch-schedule";

const week = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"];
const daily = (qty: number) => week.map((date) => ({ date, qty }));
const prep = (over: Partial<PrepToSchedule>): PrepToSchedule => ({
  id: "p", name: "Stock", unit: "l", batchYield: 10, shelfLifeDays: 4, minutesPerBatch: 60, needs: daily(4), ...over,
});
const opts = { defaultShelfLifeDays: 3, minutesPerDay: null };

describe("making each batch once for as long as it keeps", () => {
  it("a stock that keeps 4 days is made Monday for Monday to Friday's use-by, then not again", () => {
    // 4 l a day; made Monday, use by Friday (Mon + 4) covers 20 l: 2 batches.
    const s = scheduleBatches(week, [prep({})], opts);
    const made = s.days.flatMap((d) => d.batches);
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({ makeOn: "2026-12-14", batches: 2, qty: 20, useBy: "2026-12-18" });
    expect(made[0].covers).toEqual(week);
  });

  it("a dressing that keeps 1 day is made every other day, never past its use-by", () => {
    const s = scheduleBatches(week, [prep({ shelfLifeDays: 1, needs: daily(4) })], opts);
    expect(s.days.flatMap((d) => d.batches).map((b) => b.makeOn)).toEqual(["2026-12-14", "2026-12-16", "2026-12-18"]);
    for (const b of s.days.flatMap((d) => d.batches)) for (const c of b.covers) expect(c <= b.useBy).toBe(true);
  });

  it("uses yesterday's leftover before making more", () => {
    // 1-day life, 6 l Monday: one batch of 10, 4 left for Tuesday's 4.
    const s = scheduleBatches(week, [prep({ shelfLifeDays: 1, needs: [{ date: week[0], qty: 6 }, { date: week[1], qty: 4 }] })], opts);
    expect(s.days.flatMap((d) => d.batches)).toHaveLength(1);
  });

  it("assumes the venue's shelf life where the preparation has none, and says so", () => {
    const s = scheduleBatches(week, [prep({ shelfLifeDays: null })], opts);
    expect(s.days.flatMap((d) => d.batches)[0].useBy).toBe(addDays(week[0], 3));
    expect(s.warnings.map((w) => w.kind)).toContain("DEFAULT_SHELF_LIFE");
  });
});

describe("conflicts are warned about, not quietly fixed", () => {
  it("a day over the kitchen's hours is named, with what could move earlier", () => {
    const sauce = prep({ id: "s", name: "Sauce", shelfLifeDays: 3, minutesPerBatch: 300, needs: [{ date: week[2], qty: 5 }] });
    const stock = prep({ id: "k", name: "Stock", shelfLifeDays: 1, minutesPerBatch: 300, needs: [{ date: week[2], qty: 5 }] });
    const s = scheduleBatches(week, [sauce, stock], { ...opts, minutesPerDay: 480 });
    const w = s.warnings.find((x) => x.kind === "OVER_CAPACITY")!;
    expect(w.date).toBe(week[2]);
    expect(w.text).toContain("10 h of prep against 8 h");
    expect(w.text).toContain("Sauce (as early as 2026-12-14)");
    expect(w.text).toContain("Stock (as early as 2026-12-15)");
    // Nothing was moved.
    expect(s.days[2].batches.map((b) => b.name)).toEqual(["Sauce", "Stock"]);
  });

  it("an untimed batch makes the day's total a minimum", () => {
    const s = scheduleBatches(week, [prep({ minutesPerBatch: null })], opts);
    expect(s.warnings.find((w) => w.kind === "UNTIMED")?.text).toContain("is a minimum");
  });

  it("what passes its use-by unused inside the week is named as waste", () => {
    // 2 l needed Monday only; a batch is 10; 8 l is gone by Wednesday.
    const s = scheduleBatches(week, [prep({ shelfLifeDays: 2, needs: [{ date: week[0], qty: 2 }] })], opts);
    expect(s.warnings.find((w) => w.kind === "WASTE")?.text).toContain("8 l of Stock made 2026-12-14 passes its use-by on 2026-12-16 unused");
  });

  it("but not stock still in date after the last planned day, which may yet be used", () => {
    const s = scheduleBatches(week, [prep({ shelfLifeDays: 10, needs: [{ date: week[0], qty: 2 }] })], opts);
    expect(s.warnings.filter((w) => w.kind === "WASTE")).toHaveLength(0);
  });

  it("float dust does not make an extra batch", () => {
    const s = scheduleBatches(week, [prep({ shelfLifeDays: 0, needs: [{ date: week[0], qty: (0.1 * 3 * 100) / 3 /* 10.000000000000002 */ }] })], opts);
    expect(s.days[0].batches[0].batches).toBe(1);
  });
});
