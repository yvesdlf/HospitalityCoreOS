import { describe, expect, it } from "vitest";
import { draftKey, draftToRestore, saveStateLabel } from "./daily-log";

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
