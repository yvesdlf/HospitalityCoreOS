import { describe, expect, it } from "vitest";
import { parseDraft, showNumber } from "./number-draft";

describe("a half-typed number is not a number yet", () => {
  it("passes a complete number through as typed", () => {
    expect(["2", "24", "0.5", "12.75", ".5", "1,5"].map((t) => parseDraft(t))).toEqual([2, 24, 0.5, 12.75, 0.5, 1.5]);
  });
  it("holds a blank or half-typed box, rather than snapping it to 1 or 0", () => {
    expect(["", " ", "-", "0.", "1e", "abc", "1.2.3"].map((t) => parseDraft(t))).toEqual([null, null, null, 0, null, null, null]);
  });
  it("keeps to the box's range and whole numbers where asked", () => {
    expect(parseDraft("0", { min: 0.001 })).toBeNull();
    expect(parseDraft("120", { max: 99 })).toBeNull();
    expect(parseDraft("2.5", { integer: true })).toBeNull();
    expect(parseDraft("3", { integer: true, min: 1 })).toBe(3);
  });
  it("shows an outside number plainly, and nothing for none", () => {
    expect([showNumber(24), showNumber(0.5), showNumber(null), showNumber(undefined)]).toEqual(["24", "0.5", "", ""]);
  });
});
