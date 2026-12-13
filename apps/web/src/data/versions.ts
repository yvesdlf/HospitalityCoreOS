// Saved versions of a product, recipe, sub-recipe or menu (0170). Read on
// the same terms as the thing itself; never written from here: a version is
// taken by the database at commit.
import { requireSupabase } from "@/lib/supabase";
import { fail } from "./_shared";
import type { Snapshot } from "@/engine/version-diff";
import type { Product, Recipe, SubRecipe } from "@ccos/shared";
import { productFromRow, recipeFromRow } from "./mappers";
import { recalculateRecipe } from "@/engine/cascade";

export type VersionedEntity = "products" | "recipes" | "sub_recipes" | "menus";

export interface EntityVersion {
  id: string; versionNo: number; savedByEmail: string | null; savedAt: string; snapshot: Snapshot;
}

export async function fetchVersions(entity: VersionedEntity, entityId: string): Promise<EntityVersion[]> {
  const { data, error } = await requireSupabase().from("entity_versions")
    .select("id, version_no, saved_by_email, saved_at, snapshot")
    .eq("entity_type", entity).eq("entity_id", entityId)
    .order("version_no", { ascending: false }).limit(200);
  if (error) fail("fetchVersions", error);
  return (data ?? []).map((r: any) => ({
    id: r.id, versionNo: r.version_no, savedByEmail: r.saved_by_email ?? null, savedAt: r.saved_at, snapshot: r.snapshot ?? {},
  }));
}

// ── Bringing a version back (AUD-004) ────────────────────────────────────────
// A revert is not a rewind. The old version's content is put back into the
// editor and saved through the ordinary Save, so it passes every rule a hand
// edit passes (who may edit, the optimistic lock, the approval workflow) and
// the database takes it as version N+1. Nothing in the history is touched.
//
// What is not brought back, and why:
//   - status: moving a dish on or off the menu is a decision with its own
//     approval (0058), not a side effect of undoing an edit;
//   - costs: they are not in a version (0166), and a cost from March is
//     wrong today. Lines are re-costed at today's prices.


export function recipeFromVersion(
  snapshot: Snapshot, current: Recipe, products: Product[], subRecipes: SubRecipe[],
): Recipe {
  const old = recipeFromRow({ ...snapshot, recipe_lines: Array.isArray(snapshot.lines) ? snapshot.lines : [] });
  const merged: Recipe = { ...old, id: current.id, status: current.status, version: current.version };
  return recalculateRecipe(
    merged,
    new Map(products.map((p) => [p.id, p])),
    new Map(subRecipes.map((s) => [s.id, s])),
  );
}

export function productFromVersion(snapshot: Snapshot, current: Product): Product {
  const old = productFromRow(snapshot);
  return { ...old, id: current.id, status: current.status, version: current.version, cost: { ...current.cost } };
}
