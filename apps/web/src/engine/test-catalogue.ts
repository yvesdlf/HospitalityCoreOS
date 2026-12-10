// Catalogue builders for engine tests: one product, preparation, dish or
// line with every field filled, so a test states only what it is about.
import type { Product, SubRecipe, Recipe, IngredientLine } from "@ccos/shared";
import { EMPTY_PREPARATION } from "@ccos/shared";

let seq = 0;
export const line = (over: Partial<IngredientLine> = {}): IngredientLine => ({
  id: `l${seq++}`,
  lineNumber: 1,
  productId: null,
  subRecipeId: null,
  nettQty: 100,
  nettUnit: "g",
  refPercent: 0,
  grossQty: 100,
  grossUnit: "g",
  costPerUnit: "1",
  lineCost: "100",
  ...over,
});

export const product = (id: string, gross: string): Product => ({
  id,
  category: "Test",
  supplier: null,
  supplierId: null,
  name: id,
  brand: null,
  packing: { packQty: 1, packUnit: "kg", unitsPerPack: 1000, unitsPerPackUnit: "g", totalQty: 1000, totalUnit: "g" },
  cost: { buyingPricePerPack: gross, buyingPricePerUnit: gross, grossPricePerUnit: gross, nettPricePerUnit: gross },
  yield_: { grossQty: 1000, grossUnit: "g", wasteQty: 0, wasteUnit: "g", nettQty: 1000, nettUnit: "g", refPercent: 0, yieldPercent: 100 },
  status: "ACTIVE",
  nutrition: { fatG: 0, carbsG: 0, proteinG: 0, vitAMg: 0, vitCMg: 0, calciumMg: 0, ironMg: 0, sodiumMg: 0, kcal: 0 },
  allergens: [],
  mayContain: [],
  allergensNeedReview: false,
  freeFrom: [],
  parLevel: null,
  reorderPoint: null,
  stockUnit: null,
  version: 1,
  allergenReviewNote: null,
  createdAt: "",
  updatedAt: "",
});

export const sub = (id: string, lines: IngredientLine[], yieldQty = 1000): SubRecipe => ({
  id,
  name: id,
  category: "Test",
  status: "ACTUAL",
  ingredientLines: lines,
  batchYield: { qty: yieldQty, unit: "g" },
  totalCost: "0",
  costPerUnit: "0",
  wastePercent: 0,
  inflationPercent: 0,
  taxPercent: 21,
  nutritionPer100g: { fatG: 0, carbsG: 0, proteinG: 0, vitAMg: 0, vitCMg: 0, calciumMg: 0, ironMg: 0, sodiumMg: 0, kcal: 0 },
  allergens: [],
  mayContain: [],
  preparation: EMPTY_PREPARATION,
  version: 1,
  createdAt: "",
  updatedAt: "",
});

export const recipe = (id: string, lines: IngredientLine[], menuPrice = "1000"): Recipe => ({
  id,
  name: id,
  category: "Test",
  status: "ACTUAL",
  ingredientLines: lines,
  portion: { yieldQty: 1, yieldUnit: "por" },
  pricing: {
    menuPrice, priceInclTax: "0", totalCost: "0", wasteAmount: "0",
    inflationAmount: "0", totalCog: "0", grossProfit: "0",
    grossProfitPercent: 0, foodCostPercent: 0, currency: "IDR",
  },
  wastePercent: 0,
  inflationPercent: 4,
  taxPercent: 21,
  nutritionPerPortion: { fatG: 0, carbsG: 0, proteinG: 0, vitAMg: 0, vitCMg: 0, calciumMg: 0, ironMg: 0, sodiumMg: 0, kcal: 0 },
  allergens: [],
  mayContain: [],
  preparation: EMPTY_PREPARATION,
  dietaryFlags: { glutenFree: true, dairyFree: true, vegetarian: false, vegan: false, nutsFree: true, soyFree: true, sulfitesFree: true },
  version: 1,
  createdAt: "",
  updatedAt: "",
});

