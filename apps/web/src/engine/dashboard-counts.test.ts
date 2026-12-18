import { describe, expect, it } from "vitest";
import { countLine, parseCounts } from "./dashboard-counts";

describe("countLine", () => {
  it("says a hidden count is not shared, never zero", () => {
    expect(countLine("Leave to decide", null)).toEqual({ label: "Leave to decide", value: "Not shared with you", tone: "hidden" });
  });
  it("says none for zero and flags anything waiting", () => {
    expect(countLine("x", 0).value).toBe("None");
    expect(countLine("x", 3).tone).toBe("attention");
    expect(countLine("x", 3, { attentionAt: 5 }).tone).toBe("none");
  });
});

describe("parseCounts", () => {
  it("keeps null as null rather than turning it into 0", () => {
    expect(parseCounts({ a: 2, b: null })).toEqual({ a: 2, b: null });
  });
});
