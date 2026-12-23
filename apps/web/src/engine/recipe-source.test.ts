import { describe, expect, it } from "vitest";
import { fitWithin, MAX_PICTURE_PAGES, planPdf } from "./recipe-source";

const words = (n: number) => "flour sugar ".repeat(n);

describe("reading a photo or PDF", () => {
  it("reads a PDF with a text layer as text, even with a picture cover", () => {
    const p = planPdf(["", words(20), words(20)]);
    expect(p.kind).toBe("text");
    if (p.kind === "text") { expect(p.text).toContain("--- page 2 ---"); expect(p.truncated).toBe(false); }
  });
  it("sends a scan as pictures, capped, and says how many were left out", () => {
    const p = planPdf(Array(7).fill(""));
    expect(p).toEqual({ kind: "pictures", pages: [1, 2, 3, 4].slice(0, MAX_PICTURE_PAGES), skipped: 3 });
  });
  it("says when the text was cut short", () => {
    const p = planPdf([words(3000)]);
    expect(p.kind === "text" && p.truncated).toBe(true);
  });
  it("shrinks a large photo and leaves a small one alone", () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });
});
