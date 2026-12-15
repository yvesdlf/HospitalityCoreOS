// ---------------------------------------------------------------------------
// PRD-007: the product list as a document, with the filters that made it
// ---------------------------------------------------------------------------
// A printed list that does not say it was filtered reads as the whole
// catalogue: forty dairy products handed to an auditor look like a venue that
// buys forty things. So the filters are written at the top, including the
// one nobody chose (archived products left out), and the count is there too.
//
// Costs follow the same rule as the screen (IAM-003): for somebody who
// cannot see them they arrive as zero, and a zero printed in a cost column is
// a claim. They are left out, and the document says so.
// ---------------------------------------------------------------------------

import type { Product } from "@ccos/shared";
import { escapeHtml } from "./print";

export interface ProductFilters {
  search: string;
  category: string; // "__all__" for none
  status: string; // "__all__" for none
  reviewOnly: boolean;
  showArchived: boolean;
}

/** The filters in words, in the order they narrow the list. */
export function describeFilters(f: ProductFilters): string[] {
  const out: string[] = [];
  if (f.search.trim()) out.push(`Matching “${f.search.trim()}”`);
  if (f.category !== "__all__") out.push(`Category: ${f.category}`);
  if (f.status !== "__all__") out.push(`Status: ${f.status.toLowerCase()}`);
  if (f.reviewOnly) out.push("Only products whose allergens need checking");
  if (!f.showArchived && f.status !== "DISCONTINUED") out.push("Archived products left out");
  return out;
}

export interface ReportColumns {
  category: boolean;
  supplier: boolean;
  pack: boolean;
  yield: boolean;
  /** False when the reader cannot see costs. */
  cost: boolean;
}

export interface ReportOptions {
  venueName: string;
  generatedAt: string; // already formatted for the venue
  columns: ReportColumns;
  formatCost: (p: Product) => string;
  formatPack: (p: Product) => string;
}

export function productListHtml(products: Product[], filters: ProductFilters, o: ReportOptions): string {
  const e = escapeHtml;
  const c = o.columns;
  const head = [
    "Name",
    c.category && "Category",
    c.supplier && "Supplier",
    c.pack && "Pack",
    c.cost && "Unit cost",
    c.yield && "Yield %",
    "Allergens",
    "Status",
  ].filter(Boolean) as string[];

  const rows = products.map((p) => {
    // A confident allergen list and one inferred from a name are different
    // statements (1169/2011), so an unchecked one says so in the same cell.
    const allergens = p.allergens.length ? p.allergens.join(", ") : "None declared";
    const cells = [
      e(p.name) + (p.brand ? `<br><small>${e(p.brand)}</small>` : ""),
      c.category && e(p.category ?? ""),
      c.supplier && e(p.supplier ?? "—"),
      c.pack && e(o.formatPack(p)),
      c.cost && `<span class="n">${e(o.formatCost(p))}</span>`,
      c.yield && `<span class="n">${e(String(p.yield_.yieldPercent ?? ""))}</span>`,
      e(allergens) + (p.allergensNeedReview ? " <b>(to be checked)</b>" : ""),
      e(p.status.toLowerCase()),
    ].filter((x) => x !== false) as string[];
    return `<tr>${cells.map((x) => `<td>${x}</td>`).join("")}</tr>`;
  });

  const filterText = describeFilters(filters);
  const notes = [
    filterText.length ? `Filtered: ${filterText.map(e).join("; ")}.` : "Every product.",
    `${products.length} product${products.length === 1 ? "" : "s"}.`,
    c.cost ? "" : "Costs are not shown to you, so they are left out.",
  ].filter(Boolean);

  return `<!doctype html><html><head><meta charset="utf-8"><title>Products — ${e(o.venueName)}</title>
<style>
body{font:11px/1.4 Arial,sans-serif;margin:16px;color:#000}
h1{font-size:16px;margin:0 0 4px}
p{margin:0 0 8px}
table{border-collapse:collapse;width:100%}
th,td{border-bottom:1px solid #999;padding:3px 4px;text-align:left;vertical-align:top}
thead th{border-bottom:2px solid #000}
thead{display:table-header-group}
tr{page-break-inside:avoid}
.n{display:block;text-align:right}
small{color:#444}
@page{margin:12mm}
</style></head><body>
<h1>Products — ${e(o.venueName)}</h1>
<p data-filters>${notes.join(" ")}</p>
<p><small>Printed ${e(o.generatedAt)}</small></p>
<table><thead><tr>${head.map((h) => `<th>${e(h)}</th>`).join("")}</tr></thead>
<tbody>${rows.join("")}</tbody></table>
</body></html>`;
}
