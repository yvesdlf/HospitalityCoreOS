// Saved versions of a product, recipe, sub-recipe or menu (0170). Read on
// the same terms as the thing itself; never written from here: a version is
// taken by the database at commit.
import { requireSupabase } from "@/lib/supabase";
import { fail } from "./_shared";
import type { Snapshot } from "@/engine/version-diff";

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
