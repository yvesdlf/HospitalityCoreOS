// ---------------------------------------------------------------------------
// Nutrition labels: EU and UAE formats (NUT-003)
// ---------------------------------------------------------------------------
// A label is a legal statement in the same way an allergen list is. The
// dangerous failure is a confident one: a row printed as "0 g" because the
// figure was never recorded, or a figure rounded into a claim. So:
//
//   - A mandatory nutrient with no recorded value is not printed as zero.
//     The label says it is not recorded and is not ready to print.
//   - A small calculated amount is printed "<0.5 g", never "0 g". The
//     rounding rules allow either for "no detectable amount", but a figure
//     calculated from ingredients has not detected anything: only an exact
//     zero from the ingredients prints as "0 g".
//
// Rounding, cited:
//   EU   European Commission, "Guidance document for competent authorities
//        for the control of compliance with EU legislation ... with regard to
//        the setting of tolerances for nutrient values declared on a label",
//        December 2012, section 4 (rounding guidelines).
//   UAE  UAE.S GSO 2233:2019 Requirements of Nutritional Labeling, rounding
//        table, as reproduced in Dubai Municipality's "Calorie Declaration
//        and Healthy Claims in Food Service Establishments" (v3.0, 2020),
//        Annex 2. The steps are the same as the EU guidance's.
//
// Energy is calculated from the macronutrients with the conversion factors
// of Regulation 1169/2011 Annex XIV (fat 37 kJ / 9 kcal per gram,
// carbohydrate and protein 17 kJ / 4 kcal), because Art 31(1) requires the
// declared energy to be calculated that way. Fibre (8 kJ / 2 kcal) is not
// recorded, so a dish's energy here leaves out its fibre's.
// ---------------------------------------------------------------------------

import Decimal from "decimal.js";

export type LabelFormat = "EU_1169" | "UAE_GSO_2233";

/** Per portion, in grams (salt in grams too). null means "not recorded". */
export interface LabelInput {
  fatG: number;
  saturatesG: number | null;
  carbsG: number;
  sugarsG: number | null;
  proteinG: number;
  saltG: number;
}

export type RowKey = "energy" | "fat" | "saturates" | "carbs" | "sugars" | "protein" | "salt";

export interface LabelRow {
  key: RowKey;
  label: string;
  /** The Arabic name, for the UAE label (GSO 9 requires Arabic). */
  arabic?: string;
  /** "of which": shown indented under the row above. */
  sub: boolean;
  per100g: string | null;
  perPortion: string | null;
  /** Percent of the reference intake per portion, or null where there is none. */
  percent: string | null;
}

export interface Label {
  format: LabelFormat;
  title: string;
  rows: LabelRow[];
  percentHeading: string;
  footnote: string;
  /** Mandatory rows with no recorded value. Non-empty means do not print. */
  missing: string[];
  warnings: string[];
}

const half = (x: number, dp: number) => new Decimal(x).toDecimalPlaces(dp, Decimal.ROUND_HALF_UP);
const fixed = (x: number, dp: number) => half(x, dp).toFixed(dp);

/** Energy: to the nearest 1 kJ / kcal, no decimals. */
export function roundEnergy(x: number): string {
  return half(x, 0).toFixed(0);
}

/**
 * Fat, carbohydrate, sugars, protein (and fibre, polyols, starch):
 * ≥ 10 g to the nearest 1 g; < 10 g and > 0.5 g to the nearest 0.1 g;
 * ≤ 0.5 g "0 g" or "<0.5 g".
 */
export function roundMacro(g: number): string {
  if (g >= 10) return `${fixed(g, 0)} g`;
  if (g > 0.5) return `${fixed(g, 1)} g`;
  return g === 0 ? "0 g" : "<0.5 g";
}

/** Saturates: ≥ 10 g to 1 g; < 10 and > 0.1 g to 0.1 g; ≤ 0.1 g "0 g" or "<0.1 g". */
export function roundSaturates(g: number): string {
  if (g >= 10) return `${fixed(g, 0)} g`;
  if (g > 0.1) return `${fixed(g, 1)} g`;
  return g === 0 ? "0 g" : "<0.1 g";
}

/** Salt: ≥ 1 g to 0.1 g; < 1 g and > 0.0125 g to 0.01 g; ≤ 0.0125 g "0 g" or "<0.01 g". */
export function roundSalt(g: number): string {
  if (g >= 1) return `${fixed(g, 1)} g`;
  if (g > 0.0125) return `${fixed(g, 2)} g`;
  return g === 0 ? "0 g" : "<0.01 g";
}

/** Annex XIV: kJ and kcal from the macronutrients. */
export function energyOf(n: Pick<LabelInput, "fatG" | "carbsG" | "proteinG">): { kj: number; kcal: number } {
  return {
    kj: n.fatG * 37 + n.carbsG * 17 + n.proteinG * 17,
    kcal: n.fatG * 9 + n.carbsG * 4 + n.proteinG * 4,
  };
}

interface FormatSpec {
  title: string;
  percentHeading: string;
  footnote: string;
  /** Reference values per day, for the percent column. */
  reference: Partial<Record<RowKey, number>>;
  names: Record<RowKey, { en: string; ar?: string }>;
}

const SPECS: Record<LabelFormat, FormatSpec> = {
  // 1169/2011 Art 30(1) for what, Annex XV for order and wording, Annex XIII
  // Part B for the reference intakes, Art 32(5) for the footnote's wording.
  EU_1169: {
    title: "Nutrition declaration",
    percentHeading: "% RI*",
    footnote: "*Reference intake of an average adult (8 400 kJ/2 000 kcal)",
    reference: { energy: 2000, fat: 70, saturates: 20, carbs: 260, sugars: 90, protein: 50, salt: 6 },
    names: {
      energy: { en: "Energy" },
      fat: { en: "Fat" },
      saturates: { en: "of which saturates" },
      carbs: { en: "Carbohydrate" },
      sugars: { en: "of which sugars" },
      protein: { en: "Protein" },
      salt: { en: "Salt" },
    },
  },
  // Reference values: GSO 2233:2019's NRVs as listed in Dubai Municipality's
  // guide (Annex 3). The mandatory list and its order follow the same seven
  // as the EU, which secondary sources give for GSO 2233; the standard's own
  // text has not been read here (see docs/PROGRESS.md). The Arabic names are
  // standard generic translations, used as they are on yves's instruction
  // (2026-12-16) until a native speaker reviews them; see docs/DECISIONS.md.
  UAE_GSO_2233: {
    title: "Nutrition facts / الحقائق التغذوية",
    percentHeading: "% DV*",
    footnote: "*Percent daily values are based on a 2 000 kcal diet (UAE.S GSO 2233:2019)",
    reference: { energy: 2000, fat: 70, saturates: 20, carbs: 260, sugars: 90, protein: 50, salt: 6 },
    names: {
      energy: { en: "Energy", ar: "الطاقة" },
      fat: { en: "Fat", ar: "الدهون" },
      saturates: { en: "of which saturated fat", ar: "منها دهون مشبعة" },
      carbs: { en: "Carbohydrate", ar: "الكربوهيدرات" },
      sugars: { en: "of which total sugars", ar: "منها سكريات كلية" },
      protein: { en: "Protein", ar: "البروتين" },
      salt: { en: "Salt", ar: "الملح" },
    },
  },
};

const ORDER: RowKey[] = ["energy", "fat", "saturates", "carbs", "sugars", "protein", "salt"];

/**
 * Builds a label from one portion's nutrients and the weight of that portion
 * as served. The weight is the caller's to get right: per 100 g of a roast is
 * per 100 g of the roast, not of the raw meat (`weightFromIngredients` says
 * when it was not weighed, and the label carries a warning).
 */
export function buildLabel(
  format: LabelFormat,
  perPortion: LabelInput,
  gramsPerPortion: number,
  opts: { weightFromIngredients?: boolean } = {},
): Label {
  if (!(gramsPerPortion > 0)) throw new Error("a portion has to weigh something");
  const spec = SPECS[format];
  const f = 100 / gramsPerPortion;
  const missing: string[] = [];
  const warnings: string[] = [];
  if (opts.weightFromIngredients) {
    warnings.push(
      "Per 100 g is worked out from the raw ingredients' weight, not the dish as served. Weigh a cooked portion and enter it before printing.",
    );
  }

  const e = energyOf(perPortion);
  const values: Record<Exclude<RowKey, "energy">, number | null> = {
    fat: perPortion.fatG,
    saturates: perPortion.saturatesG,
    carbs: perPortion.carbsG,
    sugars: perPortion.sugarsG,
    protein: perPortion.proteinG,
    salt: perPortion.saltG,
  };
  const round = (k: RowKey, g: number) =>
    k === "saturates" ? roundSaturates(g) : k === "salt" ? roundSalt(g) : roundMacro(g);

  const rows: LabelRow[] = ORDER.map((key) => {
    const name = spec.names[key];
    const sub = key === "saturates" || key === "sugars";
    if (key === "energy") {
      const energy = (k: { kj: number; kcal: number }) => `${roundEnergy(k.kj)} kJ / ${roundEnergy(k.kcal)} kcal`;
      return {
        key, label: name.en, arabic: name.ar, sub,
        per100g: energy({ kj: e.kj * f, kcal: e.kcal * f }),
        perPortion: energy(e),
        percent: percent(e.kcal, spec.reference.energy),
      };
    }
    const v = values[key];
    if (v === null) {
      missing.push(name.en.replace(/^of which /, ""));
      return { key, label: name.en, arabic: name.ar, sub, per100g: null, perPortion: null, percent: null };
    }
    return {
      key, label: name.en, arabic: name.ar, sub,
      per100g: round(key, v * f),
      perPortion: round(key, v),
      percent: percent(v, spec.reference[key]),
    };
  });

  return { format, title: spec.title, rows, percentHeading: spec.percentHeading, footnote: spec.footnote, missing, warnings };
}

/** Whole percent; a small share shows as "<1 %" rather than a misleading "0 %". */
function percent(value: number, ref: number | undefined): string | null {
  if (!ref) return null;
  const p = (value / ref) * 100;
  if (p > 0 && p < 0.5) return "<1 %";
  return `${half(p, 0).toFixed(0)} %`;
}
