// ---------------------------------------------------------------------------
// QR codes for printed sheets (RCP-008)
// ---------------------------------------------------------------------------
// A sheet on the wall goes out of date the day a price or an ingredient
// changes. The code on it is the way back to the version that is current.
// It carries a link and nothing else: the recipe's address in this app,
// which asks whoever scans it to sign in and then shows them what their
// access allows. A kitchen copy's code does not unlock the costs it left out.
//
// qrcode-generator (MIT, no dependencies) builds the matrix; this draws it
// as SVG rectangles rather than injecting the library's markup, so nothing
// here is HTML from a string.
// ---------------------------------------------------------------------------

import qrcode from "qrcode-generator";

/**
 * The code's modules, row by row, true for dark. Error correction M: a
 * sheet in a kitchen gets splashed, and M survives about 15 % damage while
 * keeping a short URL to a small, easily scanned code.
 */
export function qrMatrix(text: string): boolean[][] {
  const qr = qrcode(0, "M");
  qr.addData(text, "Byte");
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => qr.isDark(r, c)));
}

/** The address a printed sheet's code points to. */
export function recipeUrl(origin: string, id: string): string {
  return `${origin.replace(/\/+$/, "")}/recipes/${encodeURIComponent(id)}`;
}

/**
 * The address an asset's tag points to (AST-003). Scanned with a phone's
 * camera it opens in the browser; signed out, the app shows sign-in at that
 * same address and then the asset, so nothing has to remember where the scan
 * was going.
 */
export function assetUrl(origin: string, id: string): string {
  return `${origin.replace(/\/+$/, "")}/maintenance/assets/${encodeURIComponent(id)}`;
}
