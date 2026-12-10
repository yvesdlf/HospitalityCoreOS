/**
 * Run the workbook import over a real costing workbook and say, for every
 * card whose cost differs from the workbook's own figure, why. Prints counts
 * only — no names, no prices — because the workbook is the venue's and this
 * repository is public.
 *
 *   pnpm --filter web check-workbook "/path/to/COGS workbook.xlsx"
 *
 * A difference is "explained" only by something read off the workbook
 * itself, line by line:
 *   - its total misses lines its own column shows (a SUM range too short);
 *   - its lookup left a nested sub-recipe uncosted (blank line total), where
 *     the import costs it;
 *   - its line total was typed over the formula;
 *   - its cost cell was typed in, or points straight at some other cell,
 *     instead of looking the name up;
 *   - its line formula multiplies the price by another row's quantity (a
 *     reference that slipped when the rows were copied);
 *   - the line names something the workbook does not list (its own lookup
 *     left it blank or a typed figure stands in);
 *   - the line uses a sub-recipe whose own cost already differs for one of
 *     these reasons.
 * Anything else is a defect in the import, and is counted as unexplained.
 */
import { readFileSync } from "node:fs";
import { readCogsWorkbook } from "@/lib/xlsx-grid";
import { planCogsWorkbook, type WorkbookLine } from "@/engine/cogs-workbook";

const path = process.argv[2];
if (!path) throw new Error("give the workbook's path");
const buf = readFileSync(path);
const plan = planCogsWorkbook(await readCogsWorkbook(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)));

const near = (a: number, b: number, tol = 0.01) => Math.abs(a - b) <= tol;
const subOff = new Set(plan.subRecipes.filter((s) => s.statedTotalCost !== null && !near(s.totalCost.toNumber(), s.statedTotalCost)).map((s) => s.name.toLowerCase()));

function classify(card: { ingredientCost: { toNumber(): number }; statedIngredientCost: number | null; lines: WorkbookLine[] }, total: number, stated: number | null) {
  if (stated === null) return "no stated figure";
  if (near(total, stated)) return "agrees";
  const reasons = new Set<string>();
  for (const l of card.lines) {
    const mine = l.lineCost?.toNumber() ?? 0;
    const theirs = l.statedLineCost ?? 0;
    if (near(mine, theirs)) continue;
    if (l.statedLineTyped) reasons.add("workbook line total typed over its formula");
    else if (l.statedCostSource === "typed") reasons.add("workbook cost typed in, not looked up");
    else if (l.statedCostSource === "reference") reasons.add("workbook cost points at another cell, not looked up by name");
    else if (l.costPerUnit && card.lines.some((o) => o !== l && near(l.costPerUnit!.toNumber() * o.qty, theirs, 0.5))) reasons.add("workbook formula multiplies another row's quantity");
    else if (l.kind === "unresolved") reasons.add("line names something not in the workbook");
    else if (l.kind === "sub-recipe" && (l.statedLineCost === null || l.statedLineCost === 0)) reasons.add("workbook leaves a nested sub-recipe uncosted");
    else if (l.kind === "sub-recipe" && subOff.has(l.ingredient.toLowerCase())) reasons.add("uses a sub-recipe that already differs");
    else reasons.add("UNEXPLAINED line");
  }
  const statedLines = card.lines.reduce((s, l) => s + (l.statedLineCost ?? 0), 0);
  if (card.statedIngredientCost !== null && !near(statedLines, card.statedIngredientCost)) reasons.add("workbook total misses lines (SUM range)");
  if (reasons.size === 0) reasons.add("UNEXPLAINED total");
  return [...reasons].sort().join(" + ");
}

const tally = (xs: string[]) => xs.reduce<Record<string, number>>((m, k) => ((m[k] = (m[k] ?? 0) + 1), m), {});
const productsOff = plan.products.filter((p) => p.statedCostPerUnit !== null && !near(p.costPerUnit.toNumber(), p.statedCostPerUnit)).length;
const pctOff = plan.dishes.filter((d) => d.statedFoodCostPercent !== null && d.foodCostPercent && !near(d.foodCostPercent.toNumber(), d.statedFoodCostPercent, 0.1));
const problemKinds = tally(plan.problems.map((p) => `${p.sheet}: ${
  /not in the ingredients list|neither a product/.test(p.reason) ? "line names something not in the workbook"
  : /also on row/.test(p.reason) ? "duplicate product"
  : /second card/.test(p.reason) ? "duplicate card name"
  : /has no (amount|quantity)/.test(p.reason) ? "line without a quantity"
  : /card has no/.test(p.reason) ? "card without its table"
  : "other"}`));

console.log(JSON.stringify({
  params: plan.params,
  products: { count: plan.products.length, costPerUnitDiffers: productsOff },
  subRecipes: { count: plan.subRecipes.length, byReason: tally(plan.subRecipes.map((s) => classify(s, s.totalCost.toNumber(), s.statedTotalCost))) },
  dishes: { count: plan.dishes.length, byReason: tally(plan.dishes.map((d) => classify(d, d.totalCost.toNumber(), d.statedTotalCost))) },
  dishesFoodCostBeyond0_1pt: pctOff.length,
  problems: problemKinds,
}, null, 1));
