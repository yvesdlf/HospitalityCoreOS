import { describe, expect, it } from "vitest";
import { draftKey, draftToRestore, saveStateLabel } from "./daily-log";
import { coversLine, latestByKind, type Pull } from "./daily-log";

describe("daily log drafts on the device — LOG-003", () => {
  it("restores what was typed offline after the last save", () => {
    expect(draftToRestore({ text: "Walk-in alarm", savedAt: "2026-12-13T22:10:00Z" }, "", "2026-12-13T22:00:00Z"))
      .toBe("Walk-in alarm");
    expect(draftToRestore({ text: "Walk-in alarm", savedAt: "2026-12-13T22:10:00Z" }, null, null)).toBe("Walk-in alarm");
  });

  it("keeps the server's words when they were saved after the device copy", () => {
    expect(draftToRestore({ text: "old", savedAt: "2026-12-13T21:00:00Z" }, "newer from the office", "2026-12-13T22:00:00Z"))
      .toBeNull();
  });

  it("restores nothing when there is nothing different to restore", () => {
    expect(draftToRestore(null, "x", null)).toBeNull();
    expect(draftToRestore({ text: "same", savedAt: "2026-12-13T23:00:00Z" }, "same", "2026-12-13T22:00:00Z")).toBeNull();
  });

  it("keys a draft by venue, day and field, and only says Saved when it is", () => {
    expect(draftKey("o1", "2026-12-13", "summary")).toBe("hcos.dailyLog.o1.2026-12-13.summary");
    expect(saveStateLabel("on-device")).toMatch(/this device/);
    expect(saveStateLabel("saved")).toBe("Saved");
  });
});


describe("the day's figures — LOG-004", () => {
  const pull = (o: Partial<Pull>): Pull => ({ id: "x", kind: "COVERS", source: "daily_takings", takenAt: "2026-12-13T20:00:00Z",
    takenByEmail: null, payload: { covers: 80 }, overrideValue: null, overrideReason: null, ...o });

  it("takes the newest pull of each kind", () => {
    const l = latestByKind([pull({ id: "a" }), pull({ id: "b", takenAt: "2026-12-13T21:00:00Z" }), pull({ id: "w", kind: "WEATHER" })]);
    expect([l.COVERS?.id, l.WEATHER?.id, l.SALES]).toEqual(["b", "w", undefined]);
  });

  it("states an override with the takings' number beside it, and unknown as unknown", () => {
    expect(coversLine(pull({ overrideValue: 97, overrideReason: "two walk-ins seated late" })))
      .toBe("97 (the takings said 80: two walk-ins seated late)");
    expect(coversLine(pull({ payload: { covers: null } }))).toMatch(/^Unknown/);
    expect(coversLine(undefined)).toBe("Not pulled yet");
  });
});

describe("events in the area — LOG-005", () => {
  it("says what the event does to the forecast", async () => {
    const { eventEffect } = await import("./daily-log");
    expect(eventEffect({ coversOverride: 150, coversExtra: null })).toBe("forecast set to 150 covers");
    expect(eventEffect({ coversOverride: null, coversExtra: 20 })).toBe("+20 covers on the forecast");
    expect(eventEffect({ coversOverride: null, coversExtra: -10 })).toBe("-10 covers on the forecast");
    expect(eventEffect({ coversOverride: null, coversExtra: null })).toBe("no change to the forecast");
  });
});
