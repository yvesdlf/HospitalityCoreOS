import { describe, expect, it } from "vitest";
import { documentState } from "./supplier-documents";

describe("a supplier document's state (SUP-001)", () => {
  it("still holds on its last day and is expired the day after", () => {
    expect(documentState("2026-12-14", "2026-12-14")).toBe("EXPIRING");
    expect(documentState("2026-12-13", "2026-12-14")).toBe("EXPIRED");
  });
  it("warns within thirty days, across a year end", () => {
    expect(documentState("2027-01-13", "2026-12-14")).toBe("EXPIRING");
    expect(documentState("2027-01-14", "2026-12-14")).toBe("VALID");
  });
  it("does not call a missing expiry valid", () => {
    expect(documentState(null, "2026-12-14")).toBe("NO_EXPIRY");
  });
});
