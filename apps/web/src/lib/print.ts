// ---------------------------------------------------------------------------
// Printing a document of our own, which is also how it becomes a PDF
// ---------------------------------------------------------------------------
// Every browser this app supports offers "Save as PDF" in its print dialog,
// so a printable page is a PDF without a PDF library in the bundle: one less
// dependency to list, audit and keep patched, and the text stays text (it can
// be searched and read aloud), which a canvas-rendered PDF would not be.
// ---------------------------------------------------------------------------

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Opens the document in a new window and asks the browser to print it. */
export function printHtml(html: string, features = "width=900,height=700"): boolean {
  const w = window.open("", "_blank", features);
  if (!w) return false;
  w.document.write(html);
  w.document.close();
  w.focus();
  w.print();
  return true;
}
