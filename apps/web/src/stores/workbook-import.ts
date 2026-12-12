// Saving what engine/cogs-workbook-writes.ts planned. The plan's ids are
// placeholders; each record is created in turn and the placeholder is swapped
// for its real id in everything after it, which is why the plan orders
// products, then preparations with their dependencies first, then dishes.
//
// Not one transaction: a failure part-way leaves what was already created,
// as the recipe import does. The count returned says how far it got, and a
// second run skips everything already in the catalogue by name, so it picks
// up where it stopped rather than doubling.
//
// Each record is remembered against one import as it is created (0182), so
// the import can be undone. A failure part-way leaves the import holding
// what it did create, and undoing it removes exactly that.
import type { IngredientLine } from "@ccos/shared";
import type { WorkbookWrites } from "@/engine/cogs-workbook-writes";
import { createProduct, createRecipe, createSubRecipe } from "./persistence";
import { isSupabaseConfigured } from "@/lib/supabase";
import { recordImported, startImport, type ImportedKind } from "@/data/imports";

export interface WorkbookSaveResult {
  batchId: string | null;
  products: number;
  subRecipes: number;
  recipes: number;
}

export async function saveWorkbookWrites(
  writes: WorkbookWrites,
  onProgress?: (done: number, total: number) => void,
  sourceName = "workbook",
): Promise<WorkbookSaveResult> {
  const batchId = isSupabaseConfigured ? await startImport(sourceName) : null;
  const remember = (kind: ImportedKind, id: string) =>
    batchId ? recordImported(batchId, kind, id) : Promise.resolve();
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
  const result: WorkbookSaveResult = { batchId, products: 0, subRecipes: 0, recipes: 0 };

  for (const { id, ...p } of writes.products) {
    const saved = await createProduct(p);
    real.set(id, saved.id);
    await remember("PRODUCT", saved.id);
    result.products++; tick();
  }
  for (const { id, ...s } of writes.subRecipes) {
    const saved = await createSubRecipe({ ...s, ingredientLines: swap(s.ingredientLines) });
    real.set(id, saved.id);
    await remember("SUB_RECIPE", saved.id);
    result.subRecipes++; tick();
  }
  for (const { id: _id, ...r } of writes.recipes) {
    const saved = await createRecipe({ ...r, ingredientLines: swap(r.ingredientLines) });
    await remember("RECIPE", saved.id);
    result.recipes++; tick();
  }
  return result;
}
