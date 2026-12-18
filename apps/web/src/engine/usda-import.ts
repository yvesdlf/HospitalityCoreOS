// ---------------------------------------------------------------------------
// NUT-005: nutrition from a USDA FoodData Central download, matched to products
// ---------------------------------------------------------------------------
// The file is FoodData Central's own JSON: a bulk download (SR Legacy,
// Foundation, Survey or Branded), a single food's "Download JSON", or a search
// result. It is read here, in the browser, and nothing is sent anywhere. As
// every import (AGENTS §10) it is a plan first: which product would take which
// food, what would change, and what will not import and why.
//
// Nutrients are read by FDC nutrient number. Those numbers are stable across
// FDC's datasets; names are not:
//   208 energy kcal, falling back to 958 or 957 (Atwater), then 268 kJ / 4.184
//   204 fat g · 205 carbohydrate g · 203 protein g · 307 sodium mg
//   320 vitamin A, RAE, in µg (stored in mg) · 401 vitamin C mg
//   301 calcium mg · 303 iron mg
// FDC's figures are per 100 g, as products' are.
//
// A nutrient missing from the FDC record is not a zero (AGENTS §10). It is
// left as the product has it and reported, never written as 0.
//
// Matching is a suggestion, never a decision. A name match picks a candidate
// food. The person ticks what is imported, and can choose another food. Only
// nutrition is written; allergens are never inferred from a USDA description
// (1169/2011: a confident allergen claim is the dangerous failure).
// ---------------------------------------------------------------------------

import type { NutritionPer100g } from "./nutrition-engine";

export type NutrientKey = keyof NutritionPer100g;
export const NUTRIENT_KEYS: NutrientKey[] = ["kcal", "fatG", "carbsG", "proteinG", "sodiumMg", "vitAMg", "vitCMg", "calciumMg", "ironMg"];

export interface FdcFood { fdcId: string; description: string; per100g: Partial<NutritionPer100g> }

const BY_NUMBER: Record<string, { key: NutrientKey; scale: number }> = {
  "204": { key: "fatG", scale: 1 }, "205": { key: "carbsG", scale: 1 }, "203": { key: "proteinG", scale: 1 },
  "307": { key: "sodiumMg", scale: 1 }, "320": { key: "vitAMg", scale: 0.001 }, "401": { key: "vitCMg", scale: 1 },
  "301": { key: "calciumMg", scale: 1 }, "303": { key: "ironMg", scale: 1 },
};
const ENERGY_ORDER = ["208", "958", "957"];

function foodsIn(doc: unknown): unknown[] {
  if (Array.isArray(doc)) return doc;
  if (!doc || typeof doc !== "object") return [];
  const o = doc as Record<string, unknown>;
  for (const k of ["SRLegacyFoods", "FoundationFoods", "SurveyFoods", "BrandedFoods", "foods"]) {
    if (Array.isArray(o[k])) return o[k] as unknown[];
  }
  return "fdcId" in o ? [o] : [];
}

/** Read FDC JSON. Throws only when the file is not JSON at all; a food with no usable name or id is skipped and counted. */
export function parseFdc(text: string): { foods: FdcFood[]; skipped: number } {
  const doc = JSON.parse(text);
  const foods: FdcFood[] = [];
  let skipped = 0;
  for (const raw of foodsIn(doc)) {
    const f = raw as Record<string, any>;
    const description = typeof f?.description === "string" ? f.description.trim() : "";
    if (!f || f.fdcId === undefined || f.fdcId === null || !description) { skipped++; continue; }
    const amounts = new Map<string, number>();
    for (const n of Array.isArray(f.foodNutrients) ? f.foodNutrients : []) {
      const number = String(n?.nutrient?.number ?? n?.nutrientNumber ?? n?.number ?? "");
      const amount = Number(n?.amount ?? n?.value);
      if (number && Number.isFinite(amount) && !amounts.has(number)) amounts.set(number, amount);
    }
    const per100g: Partial<NutritionPer100g> = {};
    for (const [number, { key, scale }] of Object.entries(BY_NUMBER)) {
      const a = amounts.get(number);
      if (a !== undefined) per100g[key] = round(a * scale);
    }
    const kcal = ENERGY_ORDER.map((n) => amounts.get(n)).find((v) => v !== undefined);
    if (kcal !== undefined) per100g.kcal = round(kcal);
    else if (amounts.has("268")) per100g.kcal = round(amounts.get("268")! / 4.184);
    foods.push({ fdcId: String(f.fdcId), description, per100g });
  }
  return { foods, skipped };
}

const round = (n: number) => Math.round(n * 10_000) / 10_000;

const STOP = new Set(["raw", "fresh", "and", "or", "with", "the", "of", "in", "a", "nfs", "ns"]);
function words(s: string): Set<string> {
  return new Set(s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]+/g, " ").split(/\s+/)
    .map((w) => w.replace(/(es|s)$/, "")).filter((w) => (w.length > 1 || /^\d$/.test(w)) && !STOP.has(w)));
}

/** Share of the product's words found in the food's description (0..1). */
export function nameScore(product: string, food: string): number {
  const p = words(product);
  if (p.size === 0) return 0;
  const f = words(food);
  let hit = 0;
  let numberMissed = false;
  for (const w of p) {
    if (f.has(w)) hit++;
    else if (/^\d+$/.test(w)) numberMissed = true;
  }
  // A number in a name tells products apart ("Stock 2" is not "Stock 1"), so
  // missing one keeps the match below the line however many words agree.
  if (numberMissed) return Math.min(hit / p.size, MATCH_THRESHOLD - 0.01) - f.size * 0.001;
  // Ties go to the shorter description: "Butter, salted" over "Butter, whipped, with salt, light".
  return hit / p.size - f.size * 0.001;
}

export interface ImportLine {
  productId: string; productName: string;
  food: FdcFood | null; score: number;
  /** Nutrients the food has and that would change the product's figure. */
  changes: { key: NutrientKey; from: number | null; to: number }[];
  /** Nutrients the food does not have, left as the product has them. */
  missing: NutrientKey[];
  /** Ticked by default only when the match is strong. */
  suggested: boolean;
}

export const MATCH_THRESHOLD = 0.6;

export function planUsdaImport(
  products: { id: string; name: string; nutrition: Partial<NutritionPer100g> | null }[],
  foods: FdcFood[], chosen: Record<string, string> = {},
): ImportLine[] {
  const byId = new Map(foods.map((f) => [f.fdcId, f]));
  return products.map((p) => {
    let food: FdcFood | null = null;
    let score = 0;
    if (chosen[p.id] && byId.has(chosen[p.id])) {
      food = byId.get(chosen[p.id])!;
      score = 1;
    } else {
      for (const f of foods) {
        const s = nameScore(p.name, f.description);
        if (s > score) { score = s; food = f; }
      }
      if (score <= 0) food = null;
    }
    const changes: ImportLine["changes"] = [];
    const missing: NutrientKey[] = [];
    for (const key of NUTRIENT_KEYS) {
      const to = food?.per100g[key];
      if (to === undefined) { if (food) missing.push(key); continue; }
      const from = p.nutrition?.[key] ?? null;
      if (from === null || Math.abs(from - to) > 1e-9) changes.push({ key, from, to });
    }
    return { productId: p.id, productName: p.name, food, score, changes, missing,
      suggested: food !== null && (chosen[p.id] !== undefined || score >= MATCH_THRESHOLD) && changes.length > 0 };
  });
}
