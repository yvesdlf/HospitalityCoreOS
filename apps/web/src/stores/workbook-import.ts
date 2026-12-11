// Saving what engine/cogs-workbook-writes.ts planned. The plan's ids are
// placeholders; each record is created in turn and the placeholder is swapped
// for its real id in everything after it, which is why the plan orders
// products, then preparations with their dependencies first, then dishes.
//
// Not one transaction: a failure part-way leaves what was already created,
// as the recipe import does. The count returned says how far it got, and a
// second run skips everything already in the catalogue by name, so it picks
// up where it stopped rather than doubling.
import type { IngredientLine } from "@ccos/shared";
import type { WorkbookWrites } from "@/engine/cogs-workbook-writes";
import { createProduct, createRecipe, createSubRecipe } from "./persistence";

export interface WorkbookSaveResult {
  products: number;
  subRecipes: number;
  recipes: number;
}

export async function saveWorkbookWrites(
  writes: WorkbookWrites,
  onProgress?: (done: number, total: number) => void,
): Promise<WorkbookSaveResult> {
  const real = new Map<string, string>();
  const swap = (lines: IngredientLine[]) =>
    lines.map((l) => ({
      ...l,
      productId: l.productId ? (real.get(l.productId) ?? l.productId) : null,
      subRecipeId: l.subRecipeId ? (real.get(l.subRecipeId) ?? l.subRecipeId) : null,
    }));
  const total = writes.products.length + writes.subRecipes.length + writes.recipes.length;
  let done = 0;
  const tick = () => onProgress?.(++done, total);
  const result: WorkbookSaveResult = { products: 0, subRecipes: 0, recipes: 0 };

  for (const { id, ...p } of writes.products) {
    const saved = await createProduct(p);
    real.set(id, saved.id);
    result.products++; tick();
  }
  for (const { id, ...s } of writes.subRecipes) {
    const saved = await createSubRecipe({ ...s, ingredientLines: swap(s.ingredientLines) });
    real.set(id, saved.id);
    result.subRecipes++; tick();
  }
  for (const { id: _id, ...r } of writes.recipes) {
    await createRecipe({ ...r, ingredientLines: swap(r.ingredientLines) });
    result.recipes++; tick();
  }
  return result;
}
