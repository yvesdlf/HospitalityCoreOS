// ---------------------------------------------------------------------------
// AI-003: how a photo or PDF is sent to be read
// ---------------------------------------------------------------------------
// A PDF that carries its own text (exported from Word, a supplier's spec
// sheet) is read as text: exact, cheap, and any model can read it. Only a PDF
// that is a scan, with little or no text layer, is sent as page pictures,
// which needs a model that can see and is where misreadings come from.
//
// Pages are capped: a 40-page catalogue sent as pictures would cost a great
// deal to read one recipe, and the cook is asked to choose the pages instead.
// ---------------------------------------------------------------------------

export const MAX_PICTURE_PAGES = 4;
export const MAX_TEXT_CHARS = 20000;
/** Below this many characters a page is taken to be a scan. */
const TEXT_PAGE = 80;

export type PdfPlan =
  | { kind: "text"; text: string; pages: number; truncated: boolean }
  | { kind: "pictures"; pages: number[]; skipped: number };

export function planPdf(pageTexts: string[]): PdfPlan {
  const clean = pageTexts.map((t) => t.replace(/\s+/g, " ").trim());
  const withText = clean.filter((t) => t.length >= TEXT_PAGE).length;
  // Mostly text: read the text. A cover page with a photo does not make the
  // whole document a scan.
  if (clean.length > 0 && withText >= Math.ceil(clean.length / 2)) {
    const joined = clean.map((t, i) => `--- page ${i + 1} ---\n${t}`).join("\n");
    return { kind: "text", text: joined.slice(0, MAX_TEXT_CHARS), pages: clean.length, truncated: joined.length > MAX_TEXT_CHARS };
  }
  const pages = clean.map((_, i) => i + 1).slice(0, MAX_PICTURE_PAGES);
  return { kind: "pictures", pages, skipped: Math.max(0, clean.length - pages.length) };
}

/** Width and height to shrink a picture to, keeping its shape. */
export function fitWithin(width: number, height: number, max = 1600): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}
