// ---------------------------------------------------------------------------
// Allergen filter (ALG-004)
// ---------------------------------------------------------------------------
// "Which dishes can the guest with a sesame allergy have?" is the question.
// What a filter can honestly answer is narrower: which dishes declare no
// sesame. The difference is the whole of 1169/2011's caution, so the shape
// here keeps it:
//
//   * a dish that may contain an excluded allergen is hidden too, by default.
//     A trace warning is a warning; a guest with an allergy is exactly who
//     it is for. A person can choose to see them, and they are marked.
//   * a dish kept in the list whose ingredients have not been checked against
//     their labels is kept, and marked. Hiding it would be quieter; showing
//     it unmarked would be a claim nobody has made.
//   * nothing here returns "free from". The screen says "do not declare".
// ---------------------------------------------------------------------------

import { resolveAllergens } from "@/lib/allergens";

export interface FilterableDish {
  id: string;
  allergens: string[];
  mayContain?: string[];
}

export interface AllergenFilter {
  /** Registry ids the guest must avoid. Empty means no filter. */
  avoid: string[];
  /** Show dishes that only may contain an avoided allergen, marked. */
  showMayContain: boolean;
}

export type FilterVerdict =
  /** Declares none of the avoided allergens, outright or as a trace. */
  | "does_not_declare"
  /** Declares one only as "may contain"; shown only when asked for. */
  | "may_contain"
  /** Contains one. Never shown while the filter is on. */
  | "contains";

function ids(values: string[] | undefined): Set<string> {
  return new Set(
    resolveAllergens(values ?? []).map((r) => (r.known ? r.definition.id : r.raw.toLowerCase())),
  );
}

export function judgeDish(dish: FilterableDish, avoid: string[]): FilterVerdict {
  if (avoid.length === 0) return "does_not_declare";
  const contains = ids(dish.allergens);
  const traces = ids(dish.mayContain);
  const wanted = ids(avoid);
  for (const a of wanted) if (contains.has(a)) return "contains";
  for (const a of wanted) if (traces.has(a)) return "may_contain";
  return "does_not_declare";
}

/** The dishes to show, each with why it is there. Order is kept. */
export function applyAllergenFilter<T extends FilterableDish>(
  dishes: T[],
  filter: AllergenFilter,
): { dish: T; verdict: FilterVerdict }[] {
  return dishes
    .map((dish) => ({ dish, verdict: judgeDish(dish, filter.avoid) }))
    .filter(
      ({ verdict }) =>
        verdict === "does_not_declare" || (verdict === "may_contain" && filter.showMayContain),
    );
}
