// ---------------------------------------------------------------------------
// The allergen matrix as a document (ALG-005)
// ---------------------------------------------------------------------------
// What gets printed and pinned up is a menu document, so by default it lists
// the dishes a guest can order: live (ACTUAL) and live-under-revision
// (UPDATE). A draft or a discontinued dish on the wall is a claim about a
// dish nobody can order, and one more line for a server to misread.
//
// Two views of the same rows:
//   by dish      the grid, one row per dish.
//   by allergen  one block per allergen, naming the dishes that contain it
//                and those that may contain it. A server asked "what has
//                nuts" should not have to read a fourteen-column grid down
//                one column.
//
// "May contain" is shown and never merged into "contains": 1169/2011 Art 36
// treats precautionary labelling as voluntary information, distinct from the
// mandatory declaration, and a guest decides differently on each.
// Pure: no React, no Supabase.
// ---------------------------------------------------------------------------

import type { Recipe, RecipeStatus } from "@ccos/shared";
import { ALLERGEN_SUBSTANCES, resolveAllergens } from "@/lib/allergens";

export type MatrixScope = "menu" | "all";

const ON_THE_MENU: RecipeStatus[] = ["ACTUAL", "UPDATE"];

export function isOnTheMenu(recipe: Pick<Recipe, "status">): boolean {
  return ON_THE_MENU.includes(recipe.status);
}

export interface MatrixRowBase {
  recipe: Recipe;
  /** Registry ids the dish contains. */
  contains: Set<string>;
  /** Registry ids it may contain and does not contain. */
  mayContain: Set<string>;
  /** Declared values with no column: still allergens, kept visible. */
  unmapped: string[];
}

export function matrixRows(recipes: Recipe[], scope: MatrixScope, search = ""): MatrixRowBase[] {
  const q = search.trim().toLowerCase();
  return recipes
    .filter((r) => scope === "all" || isOnTheMenu(r))
    .filter((r) => !q || r.name.toLowerCase().includes(q) || r.category.toLowerCase().includes(q))
    .map((recipe) => {
      // Resolved rather than compared raw: "dairy" and MILK land in one column.
      const resolved = resolveAllergens(recipe.allergens);
      const contains = new Set(resolved.flatMap((r) => (r.known ? [r.definition.id] : [])));
      const may = resolveAllergens(recipe.mayContain ?? []);
      const mayContain = new Set(
        may.flatMap((r) => (r.known && !contains.has(r.definition.id) ? [r.definition.id] : [])));
      return {
        recipe,
        contains,
        mayContain,
        unmapped: [
          ...resolved.filter((r) => !r.known).map((r) => r.raw),
          ...may.filter((r) => !r.known).map((r) => `may contain ${r.raw}`),
        ],
      };
    })
    .sort((a, b) =>
      a.recipe.category.localeCompare(b.recipe.category) || a.recipe.name.localeCompare(b.recipe.name));
}

export interface AllergenBlock {
  id: string;
  name: string;
  contains: string[];
  mayContain: string[];
}

/** One block per regulated allergen, in registry order, every one listed. */
export function byAllergen(rows: MatrixRowBase[]): AllergenBlock[] {
  return ALLERGEN_SUBSTANCES.map((a) => ({
    id: a.id,
    name: a.name,
    contains: rows.filter((r) => r.contains.has(a.id)).map((r) => r.recipe.name),
    mayContain: rows.filter((r) => r.mayContain.has(a.id)).map((r) => r.recipe.name),
  }));
}
