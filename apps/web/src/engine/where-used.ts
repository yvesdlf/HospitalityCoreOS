// ---------------------------------------------------------------------------
// Where a product or preparation is used, directly or through another, and
// what saving the change in front of you would do to each of them
// ---------------------------------------------------------------------------
// SRF-004. getDependents (cascade.ts) already finds everything above an
// ingredient, to any depth. It returns one flat list, so the screen could not
// say which dishes use the thing itself and which reach it through a
// preparation, and it said nothing about money. A chef changing a stock wants
// to know which dishes move and by how much before they press Save.
//
// The cost after is the real cascade run on a copy: the draft replaces the
// saved entity in a copy of the catalogue, and cascadeFrom re-costs the copy.
// One engine, so the figure here is the figure the save will write.
// ---------------------------------------------------------------------------

import Decimal from "decimal.js";
import type { IngredientLine, Product, Recipe, SubRecipe } from "@ccos/shared";
import { cascadeFrom, getDependents, recalculateSubRecipe, type EntityState } from "./cascade";
import { toDecimal } from "./cost-engine";

export interface UsedBy {
  id: string;
  kind: "preparation" | "dish";
  name: string;
  /** Its own lines name the thing. Otherwise it reaches it through `via`. */
  direct: boolean;
  /** For an indirect use: the preparation on its own lines that leads there. */
  via: string | null;
  /** A preparation's batch cost before buffers, or a dish's cost of goods. */
  cost: Decimal;
  /** The same after the draft is saved; null when there is no draft. */
  costAfter: Decimal | null;
  delta: Decimal | null;
  /** Dishes only. */
  foodCostPercent: number | null;
  foodCostPercentAfter: number | null;
}

export interface Draft {
  product?: Product;
  subRecipe?: SubRecipe;
}

const uses = (lines: IngredientLine[], ids: Set<string>) =>
  lines.find((l) => (l.productId && ids.has(l.productId)) || (l.subRecipeId && ids.has(l.subRecipeId)));

const subCost = (s: SubRecipe) => toDecimal(s.totalCost);
const dishCost = (r: Recipe) => toDecimal(r.pricing.totalCog);

/**
 * Everything above `entityId`, preparations first, then dishes, each by name.
 * The entity itself is never listed, even where a cycle would put it there.
 */
export function whereUsed(entityId: string, state: EntityState, draft?: Draft): UsedBy[] {
  const dependents = getDependents(entityId, state);
  const subById = new Map(state.subRecipes.map((s) => [s.id, s]));
  const self = new Set([entityId]);
  // Anything a parent can reach the entity through: the entity, or a
  // preparation that already depends on it.
  const reaches = new Set([entityId, ...dependents.subRecipeIds]);

  const after = draft ? costAfterDraft(entityId, state, draft) : null;

  const describe = (lines: IngredientLine[], ownId: string) => {
    const direct = Boolean(uses(lines, self));
    const through = direct ? null : uses(lines, new Set([...reaches].filter((id) => id !== ownId)));
    return {
      direct,
      via: through?.subRecipeId ? (subById.get(through.subRecipeId)?.name ?? null) : null,
    };
  };

  const preparations: UsedBy[] = dependents.subRecipeIds
    .filter((id) => id !== entityId)
    .map((id) => subById.get(id))
    .filter((s): s is SubRecipe => Boolean(s))
    .map((s) => {
      const now = after?.subRecipes.get(s.id);
      return {
        id: s.id, kind: "preparation" as const, name: s.name,
        ...describe(s.ingredientLines, s.id),
        cost: subCost(s),
        costAfter: now ? subCost(now) : null,
        delta: now ? subCost(now).minus(subCost(s)) : null,
        foodCostPercent: null, foodCostPercentAfter: null,
      };
    });

  const recipeById = new Map(state.recipes.map((r) => [r.id, r]));
  const dishes: UsedBy[] = dependents.recipeIds
    .map((id) => recipeById.get(id))
    .filter((r): r is Recipe => Boolean(r))
    .map((r) => {
      const now = after?.recipes.get(r.id);
      return {
        id: r.id, kind: "dish" as const, name: r.name,
        ...describe(r.ingredientLines, r.id),
        cost: dishCost(r),
        costAfter: now ? dishCost(now) : null,
        delta: now ? dishCost(now).minus(dishCost(r)) : null,
        foodCostPercent: r.pricing.foodCostPercent,
        foodCostPercentAfter: now ? now.pricing.foodCostPercent : null,
      };
    });

  const byName = (a: UsedBy, b: UsedBy) => a.name.localeCompare(b.name);
  return [...preparations.sort(byName), ...dishes.sort(byName)];
}

function costAfterDraft(entityId: string, state: EntityState, draft: Draft) {
  let products = state.products;
  let subRecipes = state.subRecipes;
  if (draft.product) {
    products = products.map((p) => (p.id === entityId ? draft.product! : p));
  }
  if (draft.subRecipe) {
    // The draft's own cost first, from its lines as they stand on screen;
    // cascadeFrom re-costs only what depends on it.
    const productById = new Map(products.map((p) => [p.id, p]));
    const subById = new Map(subRecipes.map((s) => [s.id, s]));
    const costed = recalculateSubRecipe(draft.subRecipe, productById, subById);
    subRecipes = subRecipes.map((s) => (s.id === entityId ? costed : s));
  }
  // A copy of the catalogue; the stores never see the hypothetical figures.
  const result = cascadeFrom(entityId, { products, subRecipes, recipes: state.recipes });
  return {
    subRecipes: new Map(result.subRecipes.map((s) => [s.id, s])),
    recipes: new Map(result.recipes.map((r) => [r.id, r])),
  };
}
