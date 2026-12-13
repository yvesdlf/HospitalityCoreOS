import { describe, expect, it } from "vitest";
import { assetUrl, qrMatrix, recipeUrl } from "./qr";

describe("printed-sheet QR codes", () => {
  it("is square, with the three finder patterns a scanner looks for", () => {
    const m = qrMatrix("https://example.test/recipes/abc");
    const n = m.length;
    expect(m.every((row) => row.length === n)).toBe(true);
    // A finder is a 7x7 ring: dark border, light ring, dark 3x3 centre.
    const finderAt = (r: number, c: number) =>
      m[r][c] && m[r][c + 6] && m[r + 6][c] && m[r + 6][c + 6] && !m[r + 1][c + 1] && m[r + 3][c + 3];
    expect(finderAt(0, 0)).toBe(true);
    expect(finderAt(0, n - 7)).toBe(true);
    expect(finderAt(n - 7, 0)).toBe(true);
  });

  it("is the same code for the same address and a different one for another", () => {
    const a = qrMatrix("https://example.test/recipes/abc");
    expect(qrMatrix("https://example.test/recipes/abc")).toEqual(a);
    expect(qrMatrix("https://example.test/recipes/abd")).not.toEqual(a);
  });

  it("points at the recipe in the app, and nothing else", () => {
    expect(recipeUrl("https://app.example.test/", "8f1d-2493")).toBe("https://app.example.test/recipes/8f1d-2493");
    expect(recipeUrl("https://app.example.test", "a/b")).toBe("https://app.example.test/recipes/a%2Fb");
  });

  it("points an asset tag at the asset's page", () => {
    expect(assetUrl("https://app.example.test/", "c0de")).toBe("https://app.example.test/maintenance/assets/c0de");
    expect(assetUrl("https://app.example.test", "a b")).toBe("https://app.example.test/maintenance/assets/a%20b");
  });
});
