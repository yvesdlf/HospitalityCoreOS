import { describe, expect, it } from "vitest";
import { MOCK_PRODUCTS } from "@/data/mock-products";
import { MOCK_SUB_RECIPES } from "@/data/mock-sub-recipes";
import { MOCK_RECIPES } from "@/data/mock-recipes";
import {
  buildAllergenSnapshot,
  lookupDish,
  parseAllergenSnapshot,
  searchSnapshot,
  snapshotAge,
  SNAPSHOT_VERSION,
} from "./allergen-snapshot";

const who = { orgId: "org-1", userId: "user-1" };
const takenAt = new Date("2026-12-12T08:00:00Z");
const catalogue = { products: MOCK_PRODUCTS, subRecipes: MOCK_SUB_RECIPES, recipes: MOCK_RECIPES };

describe("allergen snapshot", () => {
  it("holds every live dish and preparation, with its allergens, and no costs", () => {
    const s = buildAllergenSnapshot(catalogue, { ...who, takenAt });
    expect(s.dishes.length).toBe(MOCK_RECIPES.length + MOCK_SUB_RECIPES.length);
    const salmon = s.dishes.find((d) => d.name === "Grilled Salmon")!;
    expect(salmon.kind).toBe("recipe");
    expect(salmon.contains).toContain("FISH");
    // Nothing a till or a supplier list could be rebuilt from.
    const json = JSON.stringify(s);
    for (const field of ["menuPrice", "totalCost", "costPerUnit", "lineCost", "supplier"]) {
      expect(json).not.toContain(field);
    }
  });

  it("leaves a discontinued dish out, so it reads as not available rather than last season's answer", () => {
    const off = { ...MOCK_RECIPES[0], status: "DISCONTINUED" as const };
    const s = buildAllergenSnapshot({ ...catalogue, recipes: [off, ...MOCK_RECIPES.slice(1)] }, { ...who, takenAt });
    expect(lookupDish(s, off.id)).toBeUndefined();
  });

  it("carries 'needs checking' from an ingredient two levels down", () => {
    const sub = MOCK_SUB_RECIPES.find((x) => x.ingredientLines.some((l) => l.productId))!;
    const productId = sub.ingredientLines.find((l) => l.productId)!.productId!;
    const products = MOCK_PRODUCTS.map((p) => ({ ...p, allergensNeedReview: p.id === productId }));
    const dish = MOCK_RECIPES.find((r) => r.ingredientLines.some((l) => l.subRecipeId === sub.id))!;
    const s = buildAllergenSnapshot({ ...catalogue, products }, { ...who, takenAt });
    expect(lookupDish(s, dish.id)!.needsChecking).toBe(true);
    const unchecked = buildAllergenSnapshot(
      { ...catalogue, products: MOCK_PRODUCTS.map((p) => ({ ...p, allergensNeedReview: false })) },
      { ...who, takenAt },
    );
    expect(lookupDish(unchecked, dish.id)!.needsChecking).toBe(false);
  });

  it("a dish it does not hold is undefined, never an empty allergen list", () => {
    const s = buildAllergenSnapshot(catalogue, { ...who, takenAt });
    expect(lookupDish(s, "not-a-dish")).toBeUndefined();
  });

  it("reads back only its own venue's and person's snapshot", () => {
    const raw = JSON.stringify(buildAllergenSnapshot(catalogue, { ...who, takenAt }));
    expect(parseAllergenSnapshot(raw, who)?.dishes.length).toBeGreaterThan(0);
    expect(parseAllergenSnapshot(raw, { ...who, orgId: "org-2" })).toBeNull();
    expect(parseAllergenSnapshot(raw, { ...who, userId: "user-2" })).toBeNull();
  });

  it("drops anything malformed or from another version rather than misreading it", () => {
    const good = buildAllergenSnapshot(catalogue, { ...who, takenAt });
    expect(parseAllergenSnapshot(null, who)).toBeNull();
    expect(parseAllergenSnapshot("{not json", who)).toBeNull();
    expect(parseAllergenSnapshot(JSON.stringify({ ...good, version: SNAPSHOT_VERSION + 1 }), who)).toBeNull();
    expect(parseAllergenSnapshot(JSON.stringify({ ...good, takenAt: "yesterday-ish" }), who)).toBeNull();
    const broken = { ...good, dishes: [{ ...good.dishes[0], contains: "MILK" }] };
    expect(parseAllergenSnapshot(JSON.stringify(broken), who)).toBeNull();
  });

  it("finds dishes by name, ignoring case", () => {
    const s = buildAllergenSnapshot(catalogue, { ...who, takenAt });
    expect(searchSnapshot(s, "  salmon ").map((d) => d.name)).toEqual(["Grilled Salmon"]);
    expect(searchSnapshot(s, "").length).toBe(s.dishes.length);
  });

  it("says how old it is", () => {
    const at = "2026-12-12T08:00:00Z";
    expect(snapshotAge(at, new Date("2026-12-12T08:00:20Z"))).toBe("just now");
    expect(snapshotAge(at, new Date("2026-12-12T08:01:00Z"))).toBe("1 minute ago");
    expect(snapshotAge(at, new Date("2026-12-12T11:00:00Z"))).toBe("3 hours ago");
    expect(snapshotAge(at, new Date("2026-12-15T08:00:00Z"))).toBe("3 days ago");
  });
});
