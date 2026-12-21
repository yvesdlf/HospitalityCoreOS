// ---------------------------------------------------------------------------
// AI-005: the assistant answers within what this person may open
// ---------------------------------------------------------------------------
// Three rules, each enforced here rather than asked of the model:
//
//  1. The model is told only of the screens this person can read. A cook
//     without Administration is not offered a link to it, and is not told it exists.
//  2. A link in the answer is kept only if it points at one of those screens.
//     Anything else, including every outside address, becomes plain text: an
//     answer that read a pasted email or label could otherwise carry a
//     phishing link with the app's authority.
//  3. The record on screen is summarised from what the app already loaded for
//     this person, which row-level security filtered. Nothing is fetched for
//     the model that the person could not have read themselves.
//
// Hiding a link is not authorisation: the database still refuses what the
// person may not do (AGENTS §1). This keeps the assistant from pointing at it.
// ---------------------------------------------------------------------------

import type { Product, Recipe } from "@ccos/shared";
import { allergenNames } from "@/lib/allergens";

export interface Screen { label: string; path: string; section: string | null }

/** Main screens, with the access-grid section that governs each. */
export const SCREENS: Screen[] = [
  { label: "Dashboard", path: "/", section: null },
  { label: "My day", path: "/my-day", section: null },
  { label: "Messages", path: "/messages", section: "MESSAGING" },
  { label: "Recipes", path: "/recipes", section: "RECIPES" },
  { label: "Sub recipes", path: "/sub-recipes", section: "RECIPES" },
  { label: "Products", path: "/products", section: "RECIPES" },
  { label: "Allergen matrix", path: "/allergen-matrix", section: "RECIPES" },
  { label: "Menus", path: "/menus", section: "MENU" },
  { label: "Menu engineering", path: "/menu-engineering", section: "MENU" },
  { label: "Purchasing", path: "/purchasing", section: "PURCHASING" },
  { label: "Suppliers", path: "/suppliers", section: "SUPPLIERS" },
  { label: "Inventory", path: "/inventory", section: "INVENTORY" },
  { label: "Stocktake", path: "/stocktake", section: "INVENTORY" },
  { label: "Sales", path: "/sales", section: "REVENUE" },
  { label: "Reports", path: "/reports", section: "COSTS" },
  { label: "Food cost", path: "/food-cost", section: "COSTS" },
  { label: "Traceability", path: "/traceability", section: "TRACEABILITY" },
  { label: "Production", path: "/production", section: "PRODUCTION" },
  { label: "Hygiene", path: "/hygiene", section: "HYGIENE" },
  { label: "Procedures", path: "/procedures", section: "HYGIENE" },
  { label: "Maintenance", path: "/maintenance", section: "MAINTENANCE" },
  { label: "Housekeeping", path: "/housekeeping", section: "HOUSEKEEPING" },
  { label: "Daily log", path: "/daily-log", section: "DAILY_LOG" },
  { label: "Human resources", path: "/human-resources", section: "PEOPLE" },
  { label: "Administration", path: "/administration", section: "ADMIN" },
];

export type Level = "NONE" | "READ" | "WRITE";

/** The screens this person can read. `everything` is the demo, with no database. */
export function screensFor(levels: Record<string, Level>, everything = false): Screen[] {
  return SCREENS.filter((s) => everything || s.section === null || (levels[s.section] ?? "NONE") !== "NONE");
}

export type Segment = { text: string; to?: string };

/** The answer split into text and links, keeping only links to `allowed`. */
export function safeLinks(answer: string, allowed: Screen[]): Segment[] {
  const out: Segment[] = [];
  const re = /\[([^\]\n]{1,120})\]\(([^)\s]{1,300})\)/g;
  let last = 0; let m: RegExpExecArray | null;
  while ((m = re.exec(answer))) {
    if (m.index > last) out.push({ text: answer.slice(last, m.index) });
    const [, label, target] = m;
    const path = target.startsWith("/") && !target.startsWith("//") ? target.split(/[?#]/)[0].replace(/\/$/, "") || "/" : null;
    const ok = path !== null && allowed.some((s) => s.path === "/" ? path === "/" : path === s.path || path.startsWith(s.path + "/"));
    out.push(ok ? { text: label, to: target } : { text: label });
    last = m.index + m[0].length;
  }
  if (last < answer.length) out.push({ text: answer.slice(last) });
  // A small model often writes the path bare ("go to [/inventory]"). A bare
  // path naming an allowed screen becomes that screen's link; any other is
  // left as text.
  const bare = /\[?(\/[a-z][a-z0-9-]*(?:\/[a-z0-9-]+)*)\]?(?=[\s.,;:)!?]|$)/g;
  const expanded: Segment[] = [];
  for (const seg of out) {
    if (seg.to) { expanded.push(seg); continue; }
    let at = 0; let b: RegExpExecArray | null;
    bare.lastIndex = 0;
    while ((b = bare.exec(seg.text))) {
      const screen = allowed.find((s) => s.path !== "/" && s.path === b![1]);
      if (!screen || (b.index > 0 && /[\w/]/.test(seg.text[b.index - 1]))) continue;
      if (b.index > at) expanded.push({ text: seg.text.slice(at, b.index) });
      expanded.push({ text: screen.label, to: screen.path });
      at = b.index + b[0].length;
    }
    if (at < seg.text.length) expanded.push({ text: seg.text.slice(at) });
  }
  out.length = 0; out.push(...expanded);
  // Merge neighbouring plain text so the result renders as few nodes.
  return out.reduce<Segment[]>((acc, s) => {
    const prev = acc[acc.length - 1];
    if (prev && !prev.to && !s.to) prev.text += s.text; else acc.push({ ...s });
    return acc;
  }, []);
}

export function screensForPrompt(screens: Screen[]): string {
  return screens.map((s) => `- ${s.label}: ${s.path}`).join("\n");
}

// ── The record on screen ────────────────────────────────────────────────────
// Short, factual, from figures the app already holds for this person.
// Allergens are listed by written name (AGENTS §8), and "none recorded" is
// said as exactly that, never as "contains no allergens".


export function describeRecipe(r: Recipe, nameOf: (productId: string | null, subRecipeId: string | null) => string, currency = ""): string {
  const lines = r.ingredientLines.slice(0, 40).map((l) => `${nameOf(l.productId, l.subRecipeId)} ${l.nettQty} ${l.nettUnit}`).join("; ");
  const allergens = allergenNames(r.allergens ?? []);
  return [
    `Recipe on screen: ${r.name} (${r.category}), status ${r.status}, yield ${r.portion.yieldQty} ${r.portion.yieldUnit}.`,
    `Cost of goods ${r.pricing.totalCog}${currency ? ` ${currency}` : ""}, menu price excl. tax ${r.pricing.menuPrice}${currency ? ` ${currency}` : ""}, food cost ${r.pricing.foodCostPercent}%.`,
    `Lines: ${lines || "none"}${r.ingredientLines.length > 40 ? ` (and ${r.ingredientLines.length - 40} more)` : ""}.`,
    `Allergens recorded: ${allergens.length ? allergens.join(", ") : "none recorded (which is not a claim that it has none)"}.`,
  ].join("\n");
}

export function describeProduct(p: Product, currency = ""): string {
  const allergens = allergenNames(p.allergens ?? []);
  return [
    `Product on screen: ${p.name} (${p.category})${p.supplier ? `, from ${p.supplier}` : ""}, status ${p.status}.`,
    `Gross price ${p.cost.grossPricePerUnit}${currency ? ` ${currency}` : ""} per ${p.yield_.nettUnit}, trim ${p.yield_.refPercent}%.`,
    `Allergens recorded: ${allergens.length ? allergens.join(", ") : "none recorded (which is not a claim that it has none)"}.`,
  ].join("\n");
}
