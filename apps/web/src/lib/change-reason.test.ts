import { describe, expect, it } from "vitest";
import { askChangeReason } from "./change-reason";

describe("askChangeReason", () => {
  it("returns the trimmed reason", () => {
    expect(askChangeReason("x", () => "  covering for Ana  ")).toBe("covering for Ana");
  });
  it("treats blank as no reason", () => {
    expect(askChangeReason("x", () => "   ")).toBeNull();
  });
  it("treats cancel as no reason", () => {
    expect(askChangeReason("x", () => null)).toBeNull();
  });
  it("says what is changing and that it is logged", () => {
    let asked = "";
    askChangeReason("Make ana@ an administrator.", (m) => { asked = m; return "x"; });
    expect(asked).toContain("Make ana@ an administrator.");
    expect(asked).toContain("permission log");
  });
});
