import { describe, expect, it } from "vitest";
import { storedName } from "./asset-documents";

describe("storedName", () => {
  it("is one safe path segment, unique by its stamp", () => {
    expect(storedName("Gas cert 2026 (final).pdf", 1700)).toBe("1700-Gas-cert-2026-final-.pdf");
    expect(storedName("../../etc/passwd", 1)).toBe("1-..-..-etc-passwd");
    expect(storedName("///", 2)).toBe("2-document");
  });
});
