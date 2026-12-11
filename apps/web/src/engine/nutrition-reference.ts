// ---------------------------------------------------------------------------
// Per 100 g, per portion, and against a reference intake (NUT-002)
// ---------------------------------------------------------------------------
// Two figures a label needs and a costing sheet does not: what 100 g of the
// dish holds, and how much of a day's reference that is.
//
// Per 100 g of a dish is per 100 g of its ingredients as weighed (nett), not
// as served. Cooking loses water, so a roast weighs less than what went into
// it and the true per-100 g figure is higher. The panel says so; a label
// made from it needs the cooked weight, which is NUT-003's.
//
// Reference sets are cited, not invented:
//   EU_FIC  Regulation (EU) 1169/2011 Annex XIII. Part A for vitamins and
//           minerals, Part B for energy and macronutrients. Salt, not sodium:
//           Annex I(11) defines salt as sodium x 2.5, and sodium has no RI.
//   US_FDA  21 CFR 101.9(c)(8)(iv) and (c)(9), the Daily Values in force
//           since 2020.
// The UK kept 1169/2011's values as retained law, so EU_FIC serves it too.
// ---------------------------------------------------------------------------

import type { NutritionPer100g } from "@ccos/shared";
import { nettGrams, type NutritionLine } from "@/engine/nutrition-engine";

export type Nutrient =
  | "kcal"
  | "fatG"
  | "carbsG"
  | "proteinG"
  | "saltG"
  | "sodiumMg"
  | "vitAMg"
  | "vitCMg"
  | "calciumMg"
  | "ironMg";

export interface ReferenceSet {
  code: string;
  name: string;
  /** What the column is called on a label in that market. */
  columnLabel: string;
  /** The statement that has to sit beside the figures, where there is one. */
  footnote: string;
  /** Salt (EU) or sodium (US) is the declared form. */
  declares: "saltG" | "sodiumMg";
  values: Partial<Record<Nutrient, number>>;
}

export const REFERENCE_SETS: ReferenceSet[] = [
  {
    code: "EU_FIC",
    name: "EU and UK reference intakes (Regulation 1169/2011)",
    columnLabel: "% RI",
    // Annex XIII Part B, point 2: the wording is set by the regulation.
    footnote: "Reference intake of an average adult (8 400 kJ/2 000 kcal)",
    declares: "saltG",
    values: {
      kcal: 2000,
      fatG: 70,
      carbsG: 260,
      proteinG: 50,
      saltG: 6,
      vitAMg: 0.8, // 800 µg
      vitCMg: 80,
      calciumMg: 800,
      ironMg: 14,
    },
  },
  {
    code: "US_FDA",
    name: "US Daily Values (21 CFR 101.9)",
    columnLabel: "% DV",
    footnote: "The % Daily Value tells you how much a nutrient in a serving contributes to a daily diet. 2,000 calories a day is used for general nutrition advice.",
    declares: "sodiumMg",
    values: {
      kcal: 2000,
      fatG: 78,
      carbsG: 275,
      proteinG: 50,
      sodiumMg: 2300,
      vitAMg: 0.9, // 900 µg RAE
      vitCMg: 90,
      calciumMg: 1300,
      ironMg: 18,
    },
  },
];

export const DEFAULT_REFERENCE = "EU_FIC";

export function referenceSet(code: string | null | undefined): ReferenceSet {
  return REFERENCE_SETS.find((r) => r.code === code) ?? REFERENCE_SETS[0];
}

/** Salt as declared in the EU: sodium x 2.5 (1169/2011 Annex I(11)). */
export function saltGrams(sodiumMg: number): number {
  return (sodiumMg * 2.5) / 1000;
}

export type NutrientValues = Record<Nutrient, number>;

export function withSalt(n: NutritionPer100g): NutrientValues {
  return {
    kcal: n.kcal,
    fatG: n.fatG,
    carbsG: n.carbsG,
    proteinG: n.proteinG,
    saltG: saltGrams(n.sodiumMg),
    sodiumMg: n.sodiumMg,
    vitAMg: n.vitAMg,
    vitCMg: n.vitCMg,
    calciumMg: n.calciumMg,
    ironMg: n.ironMg,
  };
}

/**
 * How much one portion weighs, from its ingredients' nett weights. Null when
 * any line has no weight we can read (a litre, "1 EA"): a per-100 g figure
 * from part of the dish's weight would be too high, and confidently so.
 */
export function portionGrams(
  lines: Pick<NutritionLine, "nettQty" | "nettUnit">[],
  portions: number,
): number | null {
  if (lines.length === 0 || !(portions > 0)) return null;
  let total = 0;
  for (const line of lines) {
    const g = nettGrams(line);
    if (g === null) return null;
    total += g;
  }
  return total > 0 ? total / portions : null;
}

/** Scale per-portion values to per 100 g of the portion's weight. */
export function per100gFromPortion(perPortion: NutrientValues, gramsPerPortion: number): NutrientValues {
  const f = 100 / gramsPerPortion;
  const out = {} as NutrientValues;
  for (const k of Object.keys(perPortion) as Nutrient[]) out[k] = perPortion[k] * f;
  return out;
}

/**
 * Whole percent of the reference, or null where the set has no reference for
 * that nutrient (sodium in the EU, salt in the US). Null is "no reference",
 * which the panel leaves blank rather than printing 0 %.
 */
export function percentOfReference(value: number, nutrient: Nutrient, set: ReferenceSet): number | null {
  const ref = set.values[nutrient];
  if (!ref) return null;
  return Math.round((value / ref) * 100);
}
