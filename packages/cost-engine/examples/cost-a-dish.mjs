// Cost a risotto for four: two lines, one with trim waste, a 5 % security
// margin, sold at 120,000 including 10 % VAT.
//
//   pnpm --filter @hcos/cost-engine example
import {
  calculateLineCost,
  calculateRecipeTotalCost,
  calculateCostWithMargin,
  calculateFoodCostPercent,
  calculatePriceExclVat,
  convertQuantity,
} from "@hcos/cost-engine";

// 320 g of rice, no trim, bought at 32 per gram.
const rice = calculateLineCost(320, 0, 32);
// 0.25 kg of mushrooms with 12 % trim, priced per gram: convert first.
const mushroomsG = convertQuantity("0.25", "kg", "g").quantity;
const mushrooms = calculateLineCost(mushroomsG, 12, 90);

const total = calculateRecipeTotalCost([rice, mushrooms]);
const withMargin = calculateCostWithMargin(total, 5);
const priceExVat = calculatePriceExclVat(120000 * 4, 10);
const foodCost = calculateFoodCostPercent(withMargin, priceExVat);

console.log(`mushrooms gross ${mushrooms.grossQty.toFixed(2)} g`);
console.log(`cost ${total.toFixed(2)}, with margin ${withMargin.toFixed(2)}`);
console.log(`food cost ${foodCost.toFixed(1)} %`);
