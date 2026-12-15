// ---------------------------------------------------------------------------
// NUT-004: which nutrition claims a dish may make, and why
// ---------------------------------------------------------------------------
// Regulation (EC) 1924/2006, Annex (as amended, last by 1047/2012): a
// nutrition claim may be made only where the food meets the condition the
// Annex sets for it, per 100 g of a solid or per 100 ml of a liquid. Every
// figure below is from that Annex. The UAE applies the same conditions
// (UAE.S GSO 2233 follows Codex CAC/GL 23, which sets the same thresholds for
// these claims); a venue elsewhere should check its own list.
//
// Three answers, never two. "May claim" is a legal statement a menu will
// repeat, so it is given only when every figure it rests on is known and
// final:
//   - MET       the figures meet the condition;
//   - NOT_MET   the figures fail it, and say by how much;
//   - UNKNOWN   a figure the condition needs is not recorded, or the totals
//               are a minimum (some ingredients have no data), or the portion
//               has not been weighed as served, so per 100 g is a guess.
// A minimum can still prove NOT_MET: if what is known already exceeds a
// "low" limit, the unknown part only adds to it. An estimated weight proves
// nothing either way per 100 g: a braise loses water and a risotto takes it
// up, so the raw weight can be off in both directions. A share of energy
// does not depend on weight at all, only on the data being complete.
//
// Not checked here, because they need something numbers per 100 g do not
// hold: "no added sugars" and "no added salt" (what went in, not what is
// there), "reduced" and "light" (a comparison with a similar product), and
// vitamin and mineral claims. They are named in NOT_CHECKED so a screen can
// say so rather than leave them out silently.
// ---------------------------------------------------------------------------

import Decimal from "decimal.js";

export interface ClaimInput {
  /** All per 100 g, or per 100 ml when liquid. */
  fatG: number;
  saturatesG: number | null;
  carbsG: number;
  sugarsG: number | null;
  proteinG: number;
  saltG: number | null;
  /** Not recorded by this system yet; null until it is. */
  fibreG?: number | null;
  /** Trans fat; the saturated-fat claims limit saturates and trans together. */
  transG?: number | null;
  liquid: boolean;
}

export interface ClaimContext {
  /** Some ingredients carry no nutrition data: every figure is a minimum. */
  incomplete: boolean;
  /** Per 100 g worked from raw weights, not from a portion weighed as served. */
  weightEstimated: boolean;
}

export type ClaimVerdict = "MET" | "NOT_MET" | "UNKNOWN";

export interface ClaimResult {
  key: string;
  claim: string;
  verdict: ClaimVerdict;
  reason: string;
}

export const NOT_CHECKED = [
  "No added sugars",
  "No added sodium/salt",
  "Reduced or light (needs a comparison with a similar product)",
  "Vitamin and mineral claims",
];

const fmt = (n: number) => new Decimal(n).toDecimalPlaces(n < 1 ? 3 : 1).toString();

export function kcalOf(n: Pick<ClaimInput, "fatG" | "carbsG" | "proteinG">): number {
  // 1169/2011 Annex XIV.
  return n.fatG * 9 + n.carbsG * 4 + n.proteinG * 4;
}

export function evaluateClaims(n: ClaimInput, ctx: ClaimContext): ClaimResult[] {
  const per = n.liquid ? "100 ml" : "100 g";
  const kcal = kcalOf(n);
  const pick = (solid: number, liquid: number) => (n.liquid ? liquid : solid);
  const out: ClaimResult[] = [];

  // A minimum cannot prove a "low", and an estimated weight cannot prove
  // anything per 100 g. It can disprove a "low", since what is missing only
  // adds to what is there.
  const doubt = [
    ctx.incomplete && "some ingredients have no nutrition data, so this is a minimum",
    ctx.weightEstimated && "the portion has not been weighed as served",
  ].filter(Boolean) as string[];

  /** A "no more than" condition. */
  function atMost(key: string, claim: string, what: string, value: number | null, limit: number, unit = "g") {
    if (value === null) {
      out.push({ key, claim, verdict: "UNKNOWN", reason: `${what} is not recorded` });
      return;
    }
    const figures = `${fmt(value)} ${unit} ${what} per ${per}; allowed at most ${fmt(limit)} ${unit}`;
    if (ctx.weightEstimated) {
      out.push({ key, claim, verdict: "UNKNOWN", reason: `${figures} on a raw weight, but the portion has not been weighed as served` });
    } else if (value > limit) {
      out.push({ key, claim, verdict: "NOT_MET", reason: figures });
    } else if (doubt.length) {
      out.push({ key, claim, verdict: "UNKNOWN", reason: `${figures}, but ${doubt.join(" and ")}` });
    } else {
      out.push({ key, claim, verdict: "MET", reason: figures });
    }
  }

  /** An "at least this share of energy" condition. */
  function energyShare(key: string, claim: string, what: string, grams: number, kcalPerGram: number, minPercent: number) {
    if (kcal <= 0) {
      out.push({ key, claim, verdict: "UNKNOWN", reason: "the dish has no energy to take a share of" });
      return;
    }
    const share = (grams * kcalPerGram * 100) / kcal;
    const figures = `${fmt(share)} % of the energy is from ${what}; needs at least ${minPercent} %`;
    if (ctx.incomplete) {
      // A share is a ratio of two minimums: missing data can move it either way.
      out.push({ key, claim, verdict: "UNKNOWN", reason: `${figures}, but some ingredients have no nutrition data` });
    } else {
      out.push({ key, claim, verdict: share >= minPercent ? "MET" : "NOT_MET", reason: figures });
    }
  }

  atMost("LOW_ENERGY", "Low energy", "energy", kcal, pick(40, 20), "kcal");
  if (n.liquid) atMost("ENERGY_FREE", "Energy-free", "energy", kcal, 4, "kcal");
  atMost("LOW_FAT", "Low fat", "fat", n.fatG, pick(3, 1.5));
  atMost("FAT_FREE", "Fat-free", "fat", n.fatG, 0.5);

  // Saturates and trans together, and for "low", no more than 10 % of energy.
  const satTrans = n.saturatesG === null || n.transG == null ? null : n.saturatesG + n.transG;
  for (const [key, claim, limit] of [
    ["LOW_SATURATED_FAT", "Low saturated fat", pick(1.5, 0.75)],
    ["SATURATED_FAT_FREE", "Saturated fat-free", 0.1],
  ] as const) {
    if (n.saturatesG !== null && n.saturatesG > limit && !ctx.weightEstimated) {
      out.push({ key, claim, verdict: "NOT_MET", reason: `${fmt(n.saturatesG)} g saturates per ${per} alone; allowed at most ${fmt(limit)} g with trans fat` });
    } else if (key === "LOW_SATURATED_FAT" && n.saturatesG !== null && kcal > 0 && (n.saturatesG * 9 * 100) / kcal > 10) {
      out.push({ key, claim, verdict: "NOT_MET", reason: `${fmt((n.saturatesG * 9 * 100) / kcal)} % of the energy is from saturates; allowed at most 10 %` });
    } else if (satTrans === null) {
      out.push({ key, claim, verdict: "UNKNOWN", reason: n.saturatesG === null ? "saturates are not recorded" : "trans fat is not recorded, and the limit is on saturates and trans together" });
    } else {
      atMost(key, claim, "saturates and trans fat", satTrans, limit);
    }
  }

  atMost("LOW_SUGARS", "Low sugars", "sugars", n.sugarsG, pick(5, 2.5));
  atMost("SUGARS_FREE", "Sugars-free", "sugars", n.sugarsG, 0.5);
  // Sodium 0.12 / 0.04 / 0.005 g, as salt (× 2.5) because salt is what the
  // label states (1169/2011 Annex I point 11).
  atMost("LOW_SALT", "Low salt", "salt", n.saltG, 0.3);
  atMost("VERY_LOW_SALT", "Very low salt", "salt", n.saltG, 0.1);
  atMost("SALT_FREE", "Salt-free", "salt", n.saltG, 0.0125);

  for (const [key, claim, perHundred] of [["SOURCE_OF_FIBRE", "Source of fibre", 3], ["HIGH_FIBRE", "High fibre", 6]] as const) {
    if (n.fibreG == null) out.push({ key, claim, verdict: "UNKNOWN", reason: "fibre is not recorded" });
    else if (doubt.length) out.push({ key, claim, verdict: "UNKNOWN", reason: `${fmt(n.fibreG)} g fibre per ${per}, but ${doubt.join(" and ")}` });
    else out.push({ key, claim, verdict: n.fibreG >= perHundred ? "MET" : "NOT_MET", reason: `${fmt(n.fibreG)} g fibre per ${per}; needs at least ${perHundred} g` });
  }

  energyShare("SOURCE_OF_PROTEIN", "Source of protein", "protein", n.proteinG, 4, 12);
  energyShare("HIGH_PROTEIN", "High protein", "protein", n.proteinG, 4, 20);

  return out;
}
