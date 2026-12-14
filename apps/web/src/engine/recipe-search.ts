// ---------------------------------------------------------------------------
// RCP-009: finding a dish, by words, status, allergens and what it costs
// ---------------------------------------------------------------------------
// Pure, over the recipes already in the browser, so it works offline and a
// keystroke costs a scan of memory, not a round trip. The acceptance asks for
// under 200 ms; the test holds it to that over ten times the demo menu.
//
// The cost filter is a ceiling on food cost %. A dish with no menu price has
// no food cost % at all; it is not "0 %, so under any ceiling". It is left out
// while a ceiling is set, and counted, so the screen can say how many were
// left out and why (AGENTS §10: a blank is not a zero).
// ---------------------------------------------------------------------------

import type { Recipe } from "@ccos/shared";
import { applyAllergenFilter, type AllergenFilter } from "./allergen-filter";
import { toDecimal } from "./cost-engine";

export interface RecipeCriteria {
  query: string;
  category: string | "all";
  status: string | "all";
  showArchived: boolean;
  avoid: AllergenFilter;
  /** Food cost % at or under this. Null is no ceiling. */
  maxFoodCostPercent: number | null;
}

export interface RecipeSearchResult<R> {
  dishes: R[];
  /** Left out by the cost ceiling only because they have no menu price. */
  unpricedLeftOut: number;
}

type Searchable = Pick<Recipe, "id" | "name" | "category" | "status" | "allergens"> & {
  mayContain?: string[];
  pricing: Pick<Recipe["pricing"], "menuPrice" | "foodCostPercent">;
};

export function hasPrice(r: Searchable): boolean {
  return toDecimal(r.pricing.menuPrice ?? 0).gt(0);
}

export function searchRecipes<R extends Searchable>(recipes: R[], c: RecipeCriteria): RecipeSearchResult<R> {
  const q = c.query.trim().toLowerCase();
  let unpricedLeftOut = 0;
  const kept = recipes.filter((r) => {
    if (q && !r.name.toLowerCase().includes(q) && !r.category.toLowerCase().includes(q)) return false;
    if (c.category !== "all" && r.category !== c.category) return false;
    if (c.status !== "all" && r.status !== c.status) return false;
    if (!c.showArchived && c.status !== "DISCONTINUED" && r.status === "DISCONTINUED") return false;
    if (c.maxFoodCostPercent != null) {
      if (!hasPrice(r)) {
        unpricedLeftOut++;
        return false;
      }
      if (r.pricing.foodCostPercent > c.maxFoodCostPercent) return false;
    }
    return true;
  });
  return {
    dishes: applyAllergenFilter(kept, c.avoid).map(({ dish }) => dish),
    unpricedLeftOut,
  };
}
