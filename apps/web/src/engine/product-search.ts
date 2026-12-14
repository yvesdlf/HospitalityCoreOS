// ---------------------------------------------------------------------------
// Product search that forgives a typo, and finds a product by its barcode
// (PRD-006)
// ---------------------------------------------------------------------------
// Runs over the products already in the store, so it needs no network and
// answers as you type. The ticket's bar is 100 ms; engine/product-search.test
// times five thousand products.
//
// Every word typed must match something on the product: a word that starts
// with it, contains it, or is one slip away from it (two, for words of eight
// letters or more). "parmesen" finds Parmesan; "tom pur" finds Tomato purée.
// Words shorter than four letters must match exactly or as a prefix, because
// one slip in "egg" matches "eel".
//
// A barcode is all digits. Typed or scanned in full, it finds exactly the
// product that carries it, or nothing. A scanned code that matched a product
// one digit away would be the wrong product, picked with confidence.
// ---------------------------------------------------------------------------

export interface Searchable {
  id: string;
  name: string;
  brand?: string | null;
  supplier?: string | null;
  category?: string | null;
}

export function normalise(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function words(s: string): string[] {
  return normalise(s).split(/[^a-z0-9]+/).filter(Boolean);
}

/** Damerau-Levenshtein capped at `max`: returns max + 1 once it is exceeded. */
export function withinEdits(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false;
  const n = a.length, m = b.length;
  let prev2: number[] = [];
  let prev = Array.from({ length: m + 1 }, (_, j) => j);
  for (let i = 1; i <= n; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= m; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur.push(v);
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return false;
    prev2 = prev;
    prev = cur;
  }
  return prev[m] <= max;
}

/** How well one typed word matches one word on the product; 0 is no match. */
function wordScore(q: string, w: string): number {
  if (w === q) return 4;
  if (w.startsWith(q)) return 3;
  if (q.length >= 3 && w.includes(q)) return 2;
  if (q.length < 4) return 0;
  const max = q.length >= 8 ? 2 : 1;
  // Compare against the start of a longer word too, so "tomatoe" still finds
  // "tomatoes" and a half-typed misspelling finds the whole word.
  if (withinEdits(q, w, max) || (w.length > q.length && withinEdits(q, w.slice(0, q.length), max))) return 1;
  return 0;
}

export function isBarcodeLike(query: string): boolean {
  return /^\d{8,14}$/.test(query.trim());
}

export function searchProducts<T extends Searchable>(
  products: T[],
  query: string,
  barcodes: Map<string, string> = new Map(),
): T[] {
  const q = query.trim();
  if (q === "") return products;

  if (isBarcodeLike(q)) {
    const id = barcodes.get(q);
    return id ? products.filter((p) => p.id === id) : [];
  }

  const typed = words(q);
  if (typed.length === 0) return products;
  const scored: { p: T; score: number }[] = [];
  for (const p of products) {
    const nameWords = words(p.name);
    const other = [p.brand, p.supplier, p.category].filter(Boolean).flatMap((s) => words(s!));
    let total = 0;
    let ok = true;
    for (const t of typed) {
      let best = 0;
      // Name matches count double: a search for "butter" should put Butter
      // above everything Butter Supplies Ltd delivers.
      for (const w of nameWords) best = Math.max(best, wordScore(t, w) * 2);
      if (best < 8) for (const w of other) best = Math.max(best, wordScore(t, w));
      if (best === 0) { ok = false; break; }
      total += best;
    }
    if (ok) scored.push({ p, score: total });
  }
  // Stable for equal scores, so the list keeps the store's own order there.
  return scored.sort((a, b) => b.score - a.score).map((s) => s.p);
}
