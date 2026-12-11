// ---------------------------------------------------------------------------
// From a workbook reading to the products, sub-recipes and dishes it would
// create (PRD-005, SRF-007, RCP-010)
// ---------------------------------------------------------------------------
// Every draft is costed by the app's own cascade (engine/cascade.ts), the
// code that will re-cost it every time a price changes afterwards, and the
// preview shows that figure beside the workbook reader's. If the two
// disagree, what is saved would not be what was previewed; the test on the
// generic workbook holds them within 0.01.
//
// Nothing already in the catalogue is overwritten. A product or preparation
// of the same name is used as it stands and reported: changing prices is the
// price import's job, with its own preview, and an import that quietly
// re-prices half a catalogue is the mistake both are built to prevent.
//
// Ids are placeholders until saved (`wbk:`). The writer swaps them for the
// real ones as each record is created, in this order: products, then
// preparations with the ones they use first, then dishes.
// ---------------------------------------------------------------------------

import { EMPTY_PREPARATION, type IngredientLine, type Product, type Recipe, type SubRecipe } from "@ccos/shared";
import { recalculateRecipe, recalculateSubRecipe } from "./cascade";
import { ZERO_NUTRITION } from "./nutrition-engine";
import { toDecimal } from "./cost-engine";
import type { WorkbookPlan, WorkbookLine, WorkbookSubRecipe } from "./cogs-workbook";

export type NewProduct = Omit<Product, "createdAt" | "updatedAt">;
export type NewSubRecipe = Omit<SubRecipe, "createdAt" | "updatedAt">;
export type NewRecipe = Omit<Recipe, "createdAt" | "updatedAt">;

export interface WorkbookWrites {
  products: NewProduct[];
  /** In an order where every preparation comes after the ones it uses. */
  subRecipes: NewSubRecipe[];
  recipes: NewRecipe[];
  /** Names found in the catalogue already, used as they are. */
  kept: { kind: "product" | "sub-recipe" | "recipe"; name: string }[];
  /** Dishes whose workbook reader and app cascade disagree by more than 0.01. */
  disagreements: { name: string; reader: string; app: string }[];
}

export interface Catalogue {
  products: Product[];
  subRecipes: SubRecipe[];
  recipes: Recipe[];
}

const key = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
const STAMP = "1970-01-01T00:00:00.000Z";
/** Kitchen units in the workbook are kilos and litres; a preparation yields in kilos. */
const SUB_UNIT = "KG";

export function planWorkbookWrites(plan: WorkbookPlan, catalogue: Catalogue, opts: { currency: string; taxPercent: number }): WorkbookWrites {
  const kept: WorkbookWrites["kept"] = [];
  const productIdByName = new Map<string, string>();
  const productById = new Map<string, Product>();
  for (const p of catalogue.products) { productIdByName.set(key(p.name), p.id); productById.set(p.id, p); }

  const products: NewProduct[] = [];
  for (const p of plan.products) {
    if (productIdByName.has(key(p.name))) { kept.push({ kind: "product", name: p.name }); continue; }
    const unit = p.unit ?? "KG";
    const gross = toDecimal(p.packPrice).dividedBy(p.packQty);
    // "% used" is the share left after trimming: the app carries the rest as
    // Ref %, and costs a line as gross quantity × gross price, which is the
    // same figure as the sheet's quantity × clean price.
    const ref = toDecimal(1).minus(p.usedFraction).times(100).toNumber();
    const draft: NewProduct = {
      id: `wbk:p:${p.row}`,
      name: p.name,
      category: p.category ?? "Uncategorised",
      supplier: p.supplier,
      supplierId: null,
      brand: null,
      packing: { packQty: 1, packUnit: unit, unitsPerPack: p.packQty, unitsPerPackUnit: unit, totalQty: p.packQty, totalUnit: unit },
      cost: {
        buyingPricePerPack: toDecimal(p.packPrice).toFixed(2),
        buyingPricePerUnit: gross.toFixed(4),
        grossPricePerUnit: gross.toFixed(4),
        nettPricePerUnit: p.costPerUnit.toFixed(4),
      },
      yield_: { grossQty: 1, grossUnit: unit, wasteQty: 1 - p.usedFraction, wasteUnit: unit, nettQty: p.usedFraction, nettUnit: unit, refPercent: ref, yieldPercent: 100 - ref },
      // PENDING: nobody here has bought it at this price yet.
      status: "PENDING",
      nutrition: { ...ZERO_NUTRITION },
      allergens: p.contains,
      mayContain: p.mayContain,
      freeFrom: [],
      // A workbook column is not a label. Every imported product is to be
      // checked (AGENTS.md §8); the free-from list stays empty until then.
      allergensNeedReview: true,
      allergenReviewNote: "Imported from a costing workbook: read the label and confirm.",
      parLevel: null,
      reorderPoint: null,
      stockUnit: null,
      version: 1,
    };
    products.push(draft);
    productIdByName.set(key(p.name), draft.id);
    productById.set(draft.id, { ...draft, createdAt: STAMP, updatedAt: STAMP });
  }

  // Preparations.
  const subById = new Map<string, SubRecipe>(catalogue.subRecipes.map((s) => [s.id, s]));
  const subIdByName = new Map<string, string>(catalogue.subRecipes.map((s) => [key(s.name), s.id]));
  const subIdByCard = new Map<WorkbookSubRecipe, string>();
  const byCardName = new Map<string, WorkbookSubRecipe>();
  for (const s of plan.subRecipes) if (!byCardName.has(key(s.name))) byCardName.set(key(s.name), s);

  // The reader says which card each line resolved to, whatever name the line
  // used for it (the plates often use the index's alias), so link by card.
  const cardId = (l: WorkbookLine): string | null => {
    if (!l.card) return null;
    const card = plan.subRecipes.find((s) => s.row === l.card!.row && s.col === l.card!.col);
    return card ? (subIdByCard.get(card) ?? null) : null;
  };

  const lineFrom = (l: WorkbookLine, i: number, owner: string): IngredientLine | null => {
    if (l.kind === "unresolved") return null;
    let productId: string | null = null;
    let subRecipeId: string | null = null;
    let refPercent = 0;
    let unit = SUB_UNIT;
    if (l.kind === "product") {
      productId = productIdByName.get(key(l.ingredient)) ?? null;
      const p = productId ? productById.get(productId) : undefined;
      refPercent = p?.yield_.refPercent ?? 0;
      unit = p?.packing.totalUnit ?? SUB_UNIT;
    } else {
      subRecipeId = cardId(l) ?? subIdByName.get(key(l.ingredient)) ?? null;
    }
    if (!productId && !subRecipeId) return null;
    return {
      id: `wbk:l:${owner}:${i}`, lineNumber: i + 1, productId, subRecipeId,
      nettQty: l.qty, nettUnit: unit, refPercent, grossQty: l.qty, grossUnit: unit,
      // Placeholders; the cascade fills both from the referenced record.
      costPerUnit: "0", lineCost: "0",
    };
  };

  const subRecipes: NewSubRecipe[] = [];
  const visiting = new Set<WorkbookSubRecipe>();
  const place = (s: WorkbookSubRecipe) => {
    if (subIdByCard.has(s) || visiting.has(s)) return;
    if (byCardName.get(key(s.name)) !== s) return; // a second card of a name: the reader reported it
    if (subIdByName.has(key(s.name)) && !subRecipes.some((x) => key(x.name) === key(s.name))) {
      kept.push({ kind: "sub-recipe", name: s.name });
      subIdByCard.set(s, subIdByName.get(key(s.name))!);
      return;
    }
    visiting.add(s);
    // The preparations this one uses go first, so their ids exist.
    for (const l of s.lines) if (l.kind === "sub-recipe") { const dep = byCardName.get(key(l.ingredient)); if (dep) place(dep); }
    visiting.delete(s);
    const id = `wbk:s:${s.row}:${s.col}`;
    subIdByCard.set(s, id);
    subIdByName.set(key(s.name), id);
    const draft: SubRecipe = recalculateSubRecipe({
      id, name: s.name, category: s.category ?? "Uncategorised", status: "NEW",
      ingredientLines: s.lines.map((l, i) => lineFrom(l, i, id)).filter((l): l is IngredientLine => l !== null).map((l, i) => ({ ...l, lineNumber: i + 1 })),
      batchYield: { qty: s.yieldQty.toNumber(), unit: SUB_UNIT },
      totalCost: "0", costPerUnit: "0",
      wastePercent: plan.params.subRecipeWastePercent, inflationPercent: 0, taxPercent: 0,
      nutritionPer100g: { ...ZERO_NUTRITION }, allergens: [], mayContain: [],
      preparation: EMPTY_PREPARATION, version: 1, createdAt: STAMP, updatedAt: STAMP,
    }, productById, subById);
    subById.set(id, draft);
    const { createdAt: _c, updatedAt: _u, ...rest } = draft;
    subRecipes.push(rest);
  };
  for (const s of plan.subRecipes) place(s);

  const recipeNames = new Set(catalogue.recipes.map((r) => key(r.name)));
  const recipes: NewRecipe[] = [];
  const disagreements: WorkbookWrites["disagreements"] = [];
  for (const d of plan.dishes) {
    if (recipeNames.has(key(d.name))) { kept.push({ kind: "recipe", name: d.name }); continue; }
    recipeNames.add(key(d.name));
    const id = `wbk:r:${d.row}:${d.col}`;
    const lines = d.lines.map((l, i) => lineFrom(l, i, id)).filter((l): l is IngredientLine => l !== null).map((l, i) => ({ ...l, lineNumber: i + 1 }));
    const price = toDecimal(d.menuPrice ?? 0).toFixed(2);
    const draft = recalculateRecipe({
      id, name: d.name, category: d.category ?? "Uncategorised",
      // NEW: nothing imported goes on a menu before a chef approves it.
      status: "NEW", ingredientLines: lines, portion: { yieldQty: 1, yieldUnit: "por" },
      pricing: { menuPrice: price, priceInclTax: price, totalCost: "0", wasteAmount: "0", inflationAmount: "0", totalCog: "0", grossProfit: "0", grossProfitPercent: 0, foodCostPercent: 0, currency: opts.currency },
      wastePercent: plan.params.plateWastePercent, inflationPercent: 0, taxPercent: opts.taxPercent,
      nutritionPerPortion: { ...ZERO_NUTRITION }, allergens: [], mayContain: [],
      dietaryFlags: { glutenFree: false, dairyFree: false, vegetarian: false, vegan: false, nutsFree: false, soyFree: false, sulfitesFree: false },
      preparation: EMPTY_PREPARATION, version: 1, createdAt: STAMP, updatedAt: STAMP,
    }, productById, subById);
    if (toDecimal(draft.pricing.totalCog).minus(d.totalCost).abs().gt(0.01)) {
      disagreements.push({ name: d.name, reader: d.totalCost.toFixed(2), app: draft.pricing.totalCog });
    }
    const { createdAt: _c, updatedAt: _u, ...rest } = draft;
    recipes.push(rest);
  }

  return { products, subRecipes, recipes, kept, disagreements };
}
