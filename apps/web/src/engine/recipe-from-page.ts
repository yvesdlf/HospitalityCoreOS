// ---------------------------------------------------------------------------
// AI-004: a recipe from a web page, from its own markup first
// ---------------------------------------------------------------------------
// Most recipe sites publish the recipe as schema.org JSON-LD for search
// engines. Reading that is exact, free and needs no AI, so it is tried first.
// The AI reads the page only when there is no markup, which is slower,
// costs a call and can misread.
//
// Quantities are parsed from text such as "1 1/2 cups sugar". Anything not
// understood is kept in the ingredient name and the quantity left blank. A
// blank is not a zero, and the person reviews every line before anything is
// written (AGENTS §10).
// ---------------------------------------------------------------------------

import type { ParsedRecipe, ParsedRecipeLine } from "@/engine/ai/tasks";

const UNITS = new Map<string, string>([
  ["g", "g"], ["gram", "g"], ["grams", "g"], ["gr", "g"],
  ["kg", "kg"], ["kilogram", "kg"], ["kilograms", "kg"],
  ["mg", "mg"], ["ml", "ml"], ["millilitre", "ml"], ["milliliter", "ml"], ["millilitres", "ml"], ["milliliters", "ml"],
  ["l", "l"], ["litre", "l"], ["liter", "l"], ["litres", "l"], ["liters", "l"], ["cl", "cl"], ["dl", "dl"],
  ["tsp", "tsp"], ["teaspoon", "tsp"], ["teaspoons", "tsp"], ["tbsp", "tbsp"], ["tablespoon", "tbsp"], ["tablespoons", "tbsp"], ["tbs", "tbsp"],
  ["cup", "cup"], ["cups", "cup"], ["oz", "oz"], ["ounce", "oz"], ["ounces", "oz"], ["lb", "lb"], ["lbs", "lb"], ["pound", "lb"], ["pounds", "lb"],
  ["pinch", "pinch"], ["clove", "clove"], ["cloves", "clove"], ["piece", "pc"], ["pieces", "pc"], ["pc", "pc"], ["pcs", "pc"],
]);
const VULGAR: Record<string, number> = { "½": 0.5, "⅓": 1 / 3, "⅔": 2 / 3, "¼": 0.25, "¾": 0.75, "⅕": 0.2, "⅛": 0.125 };

/** "1 1/2", "1½", "0.5", "1,5", "3/4" → a number; null for anything else. */
export function readQuantity(s: string): number | null {
  let t = s.trim();
  for (const [k, v] of Object.entries(VULGAR)) t = t.replace(new RegExp(`(\\d*)\\s*${k}`), (_, w) => String((w ? Number(w) : 0) + v));
  const mixed = t.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  const frac = t.match(/^(\d+)\/(\d+)$/);
  if (frac) return Number(frac[2]) === 0 ? null : Number(frac[1]) / Number(frac[2]);
  const n = Number(t.replace(",", "."));
  return /^\d+([.,]\d+)?$/.test(t) && Number.isFinite(n) ? Number(n.toFixed(4)) : null;
}

export function readIngredient(text: string): ParsedRecipeLine {
  const clean = text.replace(/\s+/g, " ").trim();
  const m = clean.match(/^((?:\d+\s+\d+\/\d+)|(?:\d+\/\d+)|(?:\d*[½⅓⅔¼¾⅕⅛])|(?:\d+(?:[.,]\d+)?))\s*([a-zA-Z]+\.?)?\s*(.*)$/);
  if (!m) return { ingredient: clean, quantity: null, unit: null };
  const quantity = readQuantity(m[1]);
  const word = (m[2] ?? "").replace(/\.$/, "").toLowerCase();
  const unit = UNITS.get(word) ?? null;
  const rest = (unit ? m[3] : `${m[2] ?? ""} ${m[3]}`).replace(/^of\s+/i, "").trim();
  if (quantity === null || !rest) return { ingredient: clean, quantity: null, unit: null };
  return { ingredient: rest, quantity, unit };
}

function asArray<T>(x: T | T[] | undefined | null): T[] { return x == null ? [] : Array.isArray(x) ? x : [x]; }
function isRecipe(node: any): boolean { return asArray(node?.["@type"]).some((t) => String(t).toLowerCase() === "recipe"); }
function findRecipe(node: any, depth = 0): any | null {
  if (!node || typeof node !== "object" || depth > 6) return null;
  if (isRecipe(node)) return node;
  for (const child of Array.isArray(node) ? node : [...asArray(node["@graph"]), ...asArray(node.mainEntity)]) {
    const r = findRecipe(child, depth + 1);
    if (r) return r;
  }
  return null;
}
const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/<[^>]+>/g, "").trim();

function steps(instr: any): string[] {
  const out: string[] = [];
  for (const x of asArray(instr)) {
    if (typeof x === "string") out.push(...x.split(/\n+/).map(decode).filter(Boolean));
    else if (x?.["@type"] === "HowToSection") out.push(...steps(x.itemListElement));
    else if (x?.text || x?.name) out.push(decode(String(x.text ?? x.name)));
  }
  return out;
}

/** The recipe the page publishes as schema.org JSON-LD, or null. */
export function recipeFromMarkup(html: string): ParsedRecipe | null {
  const blocks = [...html.matchAll(/<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  for (const b of blocks) {
    let data: any;
    try { data = JSON.parse(b[1].trim()); } catch { continue; }
    const r = findRecipe(data);
    if (!r) continue;
    const lines = asArray<string>(r.recipeIngredient ?? r.ingredients).map((s) => readIngredient(decode(String(s)))).filter((l) => l.ingredient);
    const y = asArray<any>(r.recipeYield).map(String)[0] ?? "";
    const ym = y.match(/(\d+(?:[.,]\d+)?)\s*(.*)/);
    const notes = ["Read from the page's own recipe markup (schema.org), not by AI."];
    const unread = lines.filter((l) => l.quantity === null).length;
    if (unread) notes.push(`${unread} ingredient line${unread === 1 ? "" : "s"} had no quantity that could be read; left blank, not zero.`);
    return {
      name: decode(String(r.name ?? "")) || "Untitled recipe",
      category: asArray<string>(r.recipeCategory).map((s) => decode(String(s)))[0] ?? null,
      yieldQty: ym ? readQuantity(ym[1]) : null,
      yieldUnit: ym ? (ym[2].trim() || "portion") : null,
      lines, method: steps(r.recipeInstructions), notes,
    };
  }
  return null;
}

/** The page's readable text, for the AI when there is no markup. Capped. */
export function pageText(html: string, max = 20000): string {
  return html
    .replace(/<(script|style|noscript|svg|nav|footer|header)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|li|h\d|div|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").replace(/\n+/g, "\n").trim().slice(0, max);
}
