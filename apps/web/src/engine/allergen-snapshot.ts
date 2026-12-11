// ---------------------------------------------------------------------------
// Allergen snapshot: what a server can read with no connection (ALG-003)
// ---------------------------------------------------------------------------
// A guest asks whether the soup has celery while the kitchen's wifi is down.
// The answer has to come from somewhere, and the only honest somewhere is the
// last list this device read from the database, labelled with when.
//
// Three rules decide the shape, all from 1169/2011's point that a confident
// wrong answer is worse than no answer:
//
//   * It carries the time it was taken, and every screen that shows it shows
//     that time. A snapshot that looks live is a stale declaration.
//   * A dish that is not in it is "not available offline", never "no
//     allergens". Silence is not a claim (lookupDish returns undefined, and
//     the caller has to say so).
//   * "Needs checking" travels with each dish, because the snapshot is read
//     exactly when nobody can go and look the label up.
//
// No costs, prices or suppliers: the snapshot sits in the browser's storage
// and outlives the session that read it, so it holds only what a server needs
// at the pass. Pure; storage is lib/allergen-snapshot-storage.ts.
// ---------------------------------------------------------------------------

import type { Product, SubRecipe, Recipe } from "@ccos/shared";
import { resolveAllergens } from "@/lib/allergens";
import { findUnverifiedAllergens } from "@/engine/allergen-review";

/** Bumped when the shape changes, so an old snapshot is dropped, not misread. */
export const SNAPSHOT_VERSION = 1;

export interface SnapshotDish {
  id: string;
  kind: "recipe" | "sub_recipe";
  name: string;
  category: string;
  /** Registry ids (or the raw value when unrecognised), in registry order. */
  contains: string[];
  mayContain: string[];
  /** An ingredient's declaration has not been checked against its label. */
  needsChecking: boolean;
}

export interface AllergenSnapshot {
  version: number;
  orgId: string;
  userId: string;
  /** ISO time the catalogue it came from was read. */
  takenAt: string;
  dishes: SnapshotDish[];
}

function ordered(values: string[] | undefined): string[] {
  return resolveAllergens(values ?? []).map((r) => (r.known ? r.definition.id : r.raw));
}

export function buildAllergenSnapshot(
  catalogue: { products: Product[]; subRecipes: SubRecipe[]; recipes: Recipe[] },
  meta: { orgId: string; userId: string; takenAt: Date },
): AllergenSnapshot {
  const sources = { products: catalogue.products, subRecipes: catalogue.subRecipes };
  const dish = (
    kind: SnapshotDish["kind"],
    e: Recipe | SubRecipe,
    category: string,
  ): SnapshotDish => ({
    id: e.id,
    kind,
    name: e.name,
    category,
    contains: ordered(e.allergens),
    mayContain: ordered(e.mayContain),
    needsChecking: findUnverifiedAllergens(e.ingredientLines, sources).length > 0,
  });

  const dishes = [
    // A discontinued dish is off the menu; a server asked about it is better
    // told it is not available than given last season's answer.
    ...catalogue.recipes.filter((r) => r.status !== "DISCONTINUED").map((r) => dish("recipe", r, r.category)),
    ...catalogue.subRecipes.filter((s) => s.status !== "DISCONTINUED").map((s) => dish("sub_recipe", s, s.category)),
  ].sort((a, b) => a.name.localeCompare(b.name));

  return {
    version: SNAPSHOT_VERSION,
    orgId: meta.orgId,
    userId: meta.userId,
    takenAt: meta.takenAt.toISOString(),
    dishes,
  };
}

/**
 * Read a stored snapshot back, refusing anything that is not one of ours for
 * this person and venue. A snapshot from another venue on a shared tablet is
 * the worst version of the wrong answer, so a mismatch is no snapshot.
 */
export function parseAllergenSnapshot(
  raw: string | null,
  expect: { orgId: string; userId: string },
): AllergenSnapshot | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  const s = value as Partial<AllergenSnapshot>;
  if (
    s?.version !== SNAPSHOT_VERSION ||
    s.orgId !== expect.orgId ||
    s.userId !== expect.userId ||
    typeof s.takenAt !== "string" ||
    Number.isNaN(Date.parse(s.takenAt)) ||
    !Array.isArray(s.dishes)
  ) {
    return null;
  }
  const dishesOk = s.dishes.every(
    (d) =>
      typeof d?.id === "string" &&
      typeof d.name === "string" &&
      Array.isArray(d.contains) &&
      Array.isArray(d.mayContain) &&
      typeof d.needsChecking === "boolean",
  );
  return dishesOk ? (s as AllergenSnapshot) : null;
}

/** Dishes whose name contains the query; every dish for a blank one. */
export function searchSnapshot(snapshot: AllergenSnapshot, query: string): SnapshotDish[] {
  const q = query.trim().toLowerCase();
  if (!q) return snapshot.dishes;
  return snapshot.dishes.filter((d) => d.name.toLowerCase().includes(q));
}

/**
 * A dish by id, or undefined. Undefined means "this device does not know",
 * and the caller must say that rather than show an empty allergen list.
 */
export function lookupDish(snapshot: AllergenSnapshot, id: string): SnapshotDish | undefined {
  return snapshot.dishes.find((d) => d.id === id);
}

/** "3 hours ago" style age, for a label that must never be left off. */
export function snapshotAge(takenAt: string, now: Date): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - Date.parse(takenAt)) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  return `${days} days ago`;
}
