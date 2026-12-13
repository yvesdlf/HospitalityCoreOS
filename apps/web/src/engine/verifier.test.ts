import { describe, expect, it } from "vitest";
import {
  canonical, defaultSettings, readingOf, runChecks, type CheckKey, type CountEntry, type HaccpReading, type VerifierSettings,
} from "./verifier";

const only = (k: CheckKey, threshold?: number): VerifierSettings => {
  const s = defaultSettings();
  s[k] = { enabled: true, threshold: threshold ?? s[k].threshold };
  return s;
};

const reading = (o: Partial<HaccpReading>): HaccpReading => ({
  recordId: "r1", formId: "fridge", coversDate: "2026-12-13", shift: "AM", completedAt: "2026-12-13T08:00:00Z",
  dueAt: null, values: { "Fridge 1": "4", "Signed": "yes" }, temperatureFields: ["Fridge 1"], ...o,
});

describe("the verifier's rule checks — VER-001", () => {
  it("does nothing while every check is off, which is how a venue starts", () => {
    expect(runChecks({ readings: [reading({ values: { "Fridge 1": "400" } })], counts: [{ lineId: "l", productId: "p", locationId: null, counted: 500, expected: 5, countedAt: "2026-12-13T08:00:00Z" }] }, defaultSettings())).toEqual([]);
  });

  it("flags a temperature no probe reads, not one that is merely out of limits", () => {
    const flags = runChecks({ readings: [
      reading({ recordId: "typo", values: { "Fridge 1": "40,0 °C" } }),       // a breach, but believable: not ours
      reading({ recordId: "blank", values: { "Fridge 1": "" } }),             // blank is not zero, and not a flag
      reading({ recordId: "impossible", values: { "Fridge 1": "400" } }),
      reading({ recordId: "too-cold", values: { "Fridge 1": -60 } }),
    ] }, only("READING_IMPOSSIBLE"));
    expect(flags.map((f) => f.recordId)).toEqual(["impossible", "too-cold"]);
    expect(flags[0].detail).not.toMatch(/@|chef/i);
  });

  it("flags readings identical to another record of the same check moments apart, and only readings", () => {
    const a = reading({ recordId: "a", completedAt: "2026-12-13T08:00:00Z" });
    const copied = reading({ recordId: "b", completedAt: "2026-12-13T08:01:00Z" });
    const laterSame = reading({ recordId: "c", completedAt: "2026-12-13T09:00:00Z" });
    const otherShift = reading({ recordId: "d", completedAt: "2026-12-13T08:01:30Z", shift: "PM" });
    const yesNoOnly = reading({ recordId: "e", formId: "store", values: { "Store locked": "yes" }, temperatureFields: [] });
    const yesNoAgain = reading({ recordId: "f", formId: "store", values: { "Store locked": "yes" }, temperatureFields: [], completedAt: "2026-12-13T08:00:30Z" });
    const flags = runChecks({ readings: [laterSame, otherShift, copied, a, yesNoOnly, yesNoAgain] }, only("READING_COPIED"));
    expect(flags.map((f) => [f.recordId, f.inputs.earlier])).toEqual([["b", "a"]]);
  });

  it("flags a record completed before its day, and one completed long after it was due", () => {
    const early = reading({ recordId: "early", coversDate: "2026-12-14", completedAt: "2026-12-13T08:00:00Z" });
    const onTheDay = reading({ recordId: "ok", coversDate: "2026-12-13", completedAt: "2026-12-12T23:30:00Z" }); // UTC+1 morning
    expect(runChecks({ readings: [early, onTheDay] }, only("READING_BEFORE_ITS_TIME")).map((f) => f.recordId)).toEqual(["early"]);

    const late = reading({ recordId: "late", dueAt: "2026-12-13T08:00:00Z", completedAt: "2026-12-13T10:01:00Z" });
    const justInTime = reading({ recordId: "fine", dueAt: "2026-12-13T08:00:00Z", completedAt: "2026-12-13T10:00:00Z" });
    const noTask = reading({ recordId: "free", dueAt: null, completedAt: "2026-12-13T23:00:00Z" });
    expect(runChecks({ readings: [late, justInTime, noTask] }, only("READING_LATE")).map((f) => f.recordId)).toEqual(["late"]);
  });

  it("flags a cooling curve that warms up or runs backwards, once per curve", () => {
    const flags = runChecks({ curves: [
      { recordId: "good", readings: [{ at: "2026-12-13T10:00:00Z", c: 70 }, { at: "2026-12-13T11:30:00Z", c: 21 }, { at: "2026-12-13T15:00:00Z", c: 4.5 }] },
      { recordId: "warms", readings: [{ at: "2026-12-13T10:00:00Z", c: 70 }, { at: "2026-12-13T11:30:00Z", c: 21 }, { at: "2026-12-13T15:00:00Z", c: 25 }, { at: "2026-12-13T16:00:00Z", c: 30 }] },
      { recordId: "backwards", readings: [{ at: "2026-12-13T10:00:00Z", c: 70 }, { at: "2026-12-13T09:00:00Z", c: 20 }] },
      { recordId: "probe-wobble", readings: [{ at: "2026-12-13T10:00:00Z", c: 8 }, { at: "2026-12-13T10:30:00Z", c: 8.6 }] },
    ] }, only("COOLING_OUT_OF_ORDER"));
    expect(flags.map((f) => f.recordId)).toEqual(["warms", "backwards"]);
  });

  it("flags a count many times off what was expected, and the same shelf counted twice with different answers", () => {
    const c = (o: Partial<CountEntry>): CountEntry => ({ lineId: "l", productId: "flour", locationId: "dry", counted: 10, expected: 12, countedAt: "2026-12-13T08:00:00Z", ...o });
    expect(runChecks({ counts: [
      c({ lineId: "grams-for-kilos", counted: 2500, expected: 2.5 }),
      c({ lineId: "a-tenth", counted: 0.4, expected: 5 }),
      c({ lineId: "short-but-plausible", counted: 0, expected: 0.5 }),   // under one unit expected: no ratio
      c({ lineId: "ordinary-shortfall", counted: 7, expected: 12 }),
      c({ lineId: "nothing-expected", counted: 30, expected: null }),
    ] }, only("COUNT_IMPLAUSIBLE")).map((f) => f.recordId)).toEqual(["grams-for-kilos", "a-tenth"]);

    const flags = runChecks({ counts: [
      c({ lineId: "first" }),
      c({ lineId: "second", counted: 14, countedAt: "2026-12-13T08:20:00Z" }),
      c({ lineId: "agreeing", counted: 14, countedAt: "2026-12-13T08:25:00Z" }),
      c({ lineId: "next-day", counted: 3, countedAt: "2026-12-14T08:00:00Z" }),
      c({ lineId: "other-shelf", locationId: "walk-in", counted: 1, countedAt: "2026-12-13T08:05:00Z" }),
    ] }, only("COUNT_TWICE"));
    expect(flags.map((f) => [f.recordId, f.inputs.earlier])).toEqual([["second", "first"], ["agreeing", "first"]]);
  });

  it("reads a temperature written several ways, and never reads a blank as zero", () => {
    expect([readingOf("4"), readingOf(" 4,5 °C "), readingOf(3), readingOf(""), readingOf("n/a"), readingOf(null)])
      .toEqual([4, 4.5, 3, null, null, null]);
  });

  it("serialises equal inputs identically, whatever order their keys were written in", () => {
    expect(canonical({ b: 1, a: { y: [2, { d: 1, c: 2 }], x: null } })).toBe(canonical({ a: { x: null, y: [2, { c: 2, d: 1 }] }, b: 1 }));
  });
});
