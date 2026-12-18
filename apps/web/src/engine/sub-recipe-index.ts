// ---------------------------------------------------------------------------
// SRF-006: sorting the preparations list
// ---------------------------------------------------------------------------
// Costs are decimal strings. Sorting them as strings puts "900" after
// "1000", and as floats is fine for ordering but not for ties, so they are
// compared as decimals. Ties fall back to the name, then the id, so the same
// list always comes out in the same order.
// ---------------------------------------------------------------------------

import type { SubRecipe } from "@ccos/shared";
import { toDecimal } from "./cost-engine";

export type SubRecipeSortKey = "name" | "category" | "status" | "totalCost" | "costPerUnit";
export type SortDirection = "asc" | "desc";

function compareBy(key: SubRecipeSortKey, a: SubRecipe, b: SubRecipe): number {
  switch (key) {
    case "totalCost":
      return toDecimal(a.totalCost).comparedTo(toDecimal(b.totalCost));
    case "costPerUnit":
      return toDecimal(a.costPerUnit).comparedTo(toDecimal(b.costPerUnit));
    case "category":
      return (a.category ?? "").localeCompare(b.category ?? "");
    case "status":
      return a.status.localeCompare(b.status);
    default:
      return a.name.localeCompare(b.name);
  }
}

export function sortSubRecipes(list: SubRecipe[], key: SubRecipeSortKey, dir: SortDirection): SubRecipe[] {
  const sign = dir === "asc" ? 1 : -1;
  return [...list].sort((a, b) =>
    sign * compareBy(key, a, b) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}
