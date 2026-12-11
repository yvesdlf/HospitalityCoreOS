// ---------------------------------------------------------------------------
// Reading a costing workbook laid out the way the venue's COGS sheets are
// (PRD-005, SRF-007, RCP-010)
// ---------------------------------------------------------------------------
// Three sheets, three layouts:
//
//   Ingredients List      one row per product under a header row; the
//                         allergen columns are ● contains, M may contain,
//                         ○ absent.
//   Food Sub Recipes      cards tiled across and down the sheet: "RECIPE" and
//                         the name, a header row, ingredient lines, then
//                         "Final Weight / Volume" and the totals.
//   Food Cost Per Plate   the same idea for dishes, with a menu price, and
//                         lines that are products or sub-recipes.
//
// The workbook's own computed figures are read as "stated" and never used to
// cost anything. Costs are worked out again here, through the cost engine,
// from the prices and quantities alone. The difference between the two is the
// test: a stated figure is the only check that is not this code agreeing
// with itself.
//
// "○ absent" is not imported as "free from". It is the sheet saying nothing
// was marked, about a generic ingredient, and a free-from claim is somebody
// reading the label of the jar the kitchen buys (AGENTS.md §8, 0171). Every
// imported product is marked as needing its allergens checked.
//
// Pure: the grid is handed in, so the preview and the commit cannot disagree.
// ---------------------------------------------------------------------------

import type Decimal from "decimal.js";
import {
  calculateCostWithMargin,
  calculateFoodCostPercent,
  calculateLineCost,
  calculateRecipeTotalCost,
  toDecimal,
} from "./cost-engine";

/** A cell as the workbook last calculated it: text, a number, or nothing. */
export type CellValue = string | number | null;

export interface Grid {
  /** 1-based row and column, like the sheet. */
  cell(row: number, col: number): CellValue;
  /** The sheet-qualified address a formula in this cell points at, if it is a bare reference. */
  ref?(row: number, col: number): { sheet: string; row: number; col: number } | null;
  /** Whether the cell holds a formula rather than a typed value. */
  isFormula?(row: number, col: number): boolean;
  rowCount: number;
  columnCount: number;
}

export interface WorkbookGrids {
  ingredients?: Grid;
  subRecipes?: Grid;
  plates?: Grid;
  /** "SR Cost Index": which name the plates use for which sub-recipe card. */
  subRecipeIndex?: Grid;
}

export interface WorkbookProblem {
  sheet: string;
  row: number;
  reason: string;
}

export interface WorkbookProduct {
  row: number;
  name: string;
  category: string | null;
  unit: string | null;
  supplier: string | null;
  packQty: number;
  packPrice: number;
  /** Usable share of what is bought, 0–1. Trim is 1 minus this. */
  usedFraction: number;
  costPerUnit: Decimal;
  statedCostPerUnit: number | null;
  contains: string[];
  mayContain: string[];
}

export interface WorkbookLine {
  row: number;
  ingredient: string;
  qty: number;
  unit: string | null;
  kind: "product" | "sub-recipe" | "unresolved";
  costPerUnit: Decimal | null;
  lineCost: Decimal | null;
  /** The line total the workbook shows, blank where its lookup found nothing. */
  statedLineCost: number | null;
  /**
   * The workbook's line total was typed over its formula. Its figure is then
   * whatever somebody wrote, not price times quantity, and disagreeing with it
   * says nothing about the import.
   */
  statedLineTyped: boolean;
  /**
   * Where the workbook's own cost for this line came from. "lookup" is the
   * sheet's formula finding the name; "reference" is a cell pointed straight
   * at some other cell, which need not be the thing the line names (the
   * venue's workbook has a herb pointing at a sauce's cost); "typed" is a
   * number written in. The import always resolves by name and never follows
   * a reference, so only "lookup" lines are expected to agree.
   */
  statedCostSource: CostSource;
  /** For a sub-recipe line: the card it resolved to, by its position on the sheet. */
  card?: { row: number; col: number };
}

export type CostSource = "lookup" | "reference" | "typed" | "unknown";

export interface WorkbookSubRecipe {
  row: number;
  col: number;
  name: string;
  category: string | null;
  lines: WorkbookLine[];
  yieldQty: Decimal;
  ingredientCost: Decimal;
  totalCost: Decimal;
  costPerUnit: Decimal;
  statedIngredientCost: number | null;
  statedTotalCost: number | null;
}

export interface WorkbookDish {
  row: number;
  col: number;
  name: string;
  category: string | null;
  menuPrice: number | null;
  lines: WorkbookLine[];
  ingredientCost: Decimal;
  totalCost: Decimal;
  foodCostPercent: Decimal | null;
  statedIngredientCost: number | null;
  statedTotalCost: number | null;
  statedFoodCostPercent: number | null;
}

export interface WorkbookPlan {
  products: WorkbookProduct[];
  subRecipes: WorkbookSubRecipe[];
  dishes: WorkbookDish[];
  params: { subRecipeWastePercent: number; plateWastePercent: number };
  problems: WorkbookProblem[];
}

const SHEETS = {
  ingredients: "Ingredients List",
  subRecipes: "Food Sub Recipes",
  plates: "Food Cost Per Plate",
} as const;

/*
 * The allergen columns' headers, read by their first word. The sheet writes
 * "MILK /\nDAIRY" and "GLUTEN\n(Wheat/Rye/...)"; the first word is what is
 * stable across versions of it.
 */
const ALLERGEN_COLUMNS: Record<string, string> = {
  GLUTEN: "GLUTEN_CEREALS", CRUSTACEANS: "CRUSTACEANS", EGGS: "EGGS", FISH: "FISH",
  PEANUTS: "PEANUTS", SOYA: "SOYBEANS", SOY: "SOYBEANS", MILK: "MILK", TREE: "TREE_NUTS",
  CELERY: "CELERY", MUSTARD: "MUSTARD", SESAME: "SESAME", SULPHITES: "SULPHITES",
  LUPIN: "LUPIN", MOLLUSCS: "MOLLUSCS",
};

const text = (v: CellValue): string => (v === null ? "" : String(v)).replace(/\s+/g, " ").trim();
const num = (v: CellValue): number | null => {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const s = text(v).replace(/,/g, "");
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};
const key = (name: string) => name.toLowerCase().replace(/\s+/g, " ").trim();

// ── Products ─────────────────────────────────────────────────────────────

function parseIngredients(g: Grid, problems: WorkbookProblem[]): WorkbookProduct[] {
  const sheet = SHEETS.ingredients;
  let header = 0;
  for (let r = 1; r <= Math.min(15, g.rowCount) && !header; r++) {
    for (let c = 1; c <= g.columnCount; c++) if (text(g.cell(r, c)).toUpperCase() === "ITEM NAME") header = r;
  }
  if (!header) {
    problems.push({ sheet, row: 0, reason: "no header row with ITEM NAME" });
    return [];
  }
  const col: Record<string, number> = {};
  const allergenCols: { col: number; code: string }[] = [];
  for (let c = 1; c <= g.columnCount; c++) {
    const h = text(g.cell(header, c)).toUpperCase();
    if (h === "ITEM NAME") col.name = c;
    else if (h === "CATEGORY") col.category = c;
    else if (h === "UNIT") col.unit = c;
    else if (h === "TOTAL QTY") col.qty = c;
    else if (h.startsWith("PROVIDER")) col.supplier = c;
    else if (h.startsWith("LOCAL PRICE")) col.price = c;
    else if (h.startsWith("PRICE PER UOM")) col.stated = c;
    else if (h.replace(/\s/g, "") === "%USED") col.used = c;
    else {
      const code = ALLERGEN_COLUMNS[h.split(/[\s/(]/)[0]];
      if (code) allergenCols.push({ col: c, code });
    }
  }
  for (const need of ["name", "qty", "price"] as const) {
    if (!col[need]) problems.push({ sheet, row: header, reason: `no ${need} column` });
  }
  if (!col.name || !col.qty || !col.price) return [];

  const out: WorkbookProduct[] = [];
  const seen = new Map<string, number>();
  for (let r = header + 1; r <= g.rowCount; r++) {
    const name = text(g.cell(r, col.name));
    if (!name) continue;
    const qty = num(g.cell(r, col.qty));
    const price = num(g.cell(r, col.price));
    const usedRaw = col.used ? num(g.cell(r, col.used)) : null;
    // A blank "% used" is the whole of it; a zero is a mistake, not a product
    // that is all waste, and would divide by zero.
    const used = usedRaw === null ? 1 : usedRaw;
    if (qty === null || qty <= 0) { problems.push({ sheet, row: r, reason: `${name}: no total quantity` }); continue; }
    if (price === null) { problems.push({ sheet, row: r, reason: `${name}: no price` }); continue; }
    if (used <= 0 || used > 1) { problems.push({ sheet, row: r, reason: `${name}: % used is ${usedRaw}` }); continue; }
    const dup = seen.get(key(name));
    if (dup) { problems.push({ sheet, row: r, reason: `${name}: also on row ${dup}; the first is kept` }); continue; }
    seen.set(key(name), r);

    const contains: string[] = [];
    const mayContain: string[] = [];
    for (const a of allergenCols) {
      const mark = text(g.cell(r, a.col)).toUpperCase();
      if (mark === "●") contains.push(a.code);
      else if (mark === "M") mayContain.push(a.code);
    }
    out.push({
      row: r,
      name,
      category: col.category ? text(g.cell(r, col.category)) || null : null,
      unit: col.unit ? text(g.cell(r, col.unit)) || null : null,
      supplier: col.supplier ? text(g.cell(r, col.supplier)) || null : null,
      packQty: qty,
      packPrice: price,
      usedFraction: used,
      costPerUnit: toDecimal(price).dividedBy(qty).dividedBy(used),
      statedCostPerUnit: col.stated ? num(g.cell(r, col.stated)) : null,
      contains,
      mayContain,
    });
  }
  return out;
}

// ── Cards ────────────────────────────────────────────────────────────────

function findCards(g: Grid): { row: number; col: number }[] {
  const cards: { row: number; col: number }[] = [];
  for (let r = 1; r <= g.rowCount; r++) {
    for (let c = 1; c <= g.columnCount; c++) {
      if (text(g.cell(r, c)).toUpperCase() === "RECIPE" && text(g.cell(r, c + 1))) cards.push({ row: r, col: c });
    }
  }
  return cards;
}

function wastePercent(g: Grid): number {
  // "WASTE %" in A1 and the fraction beside it.
  return text(g.cell(1, 1)).toUpperCase().startsWith("WASTE") ? (num(g.cell(1, 2)) ?? 0) * 100 : 0;
}

/** Find the row at or below `from` whose cell in `col` starts with `label`, within `span` rows. */
function rowOf(g: Grid, from: number, col: number, label: string, span = 60): number | null {
  for (let r = from; r <= Math.min(g.rowCount, from + span); r++) {
    if (text(g.cell(r, col)).toUpperCase().startsWith(label)) return r;
    // The next card starts: this one never had the row.
    if (r > from && text(g.cell(r, col)).toUpperCase() === "RECIPE") return null;
  }
  return null;
}

type Cell = { row: number; col: number };
const costSource = (g: Grid, r: number, c: number): CostSource => {
  if (!g.isFormula) return "unknown";
  if (g.ref?.(r, c)) return "reference";
  if (g.isFormula(r, c)) return "lookup";
  return g.cell(r, c) === null ? "lookup" : "typed";
};
const typedOver = (g: Grid, r: number, c: number) => !!g.isFormula && g.cell(r, c) !== null && !g.isFormula(r, c);

// ── The whole workbook ───────────────────────────────────────────────────

export function planCogsWorkbook(grids: WorkbookGrids): WorkbookPlan {
  const problems: WorkbookProblem[] = [];
  const products = grids.ingredients ? parseIngredients(grids.ingredients, problems) : [];
  const byProduct = new Map(products.map((p) => [key(p.name), p]));

  // Sub-recipes: read every card first, cost them after, because a card may
  // use another card further down the sheet.
  const subGrid = grids.subRecipes;
  const subWaste = subGrid ? wastePercent(subGrid) : 0;
  type RawSub = { row: number; col: number; name: string; category: string | null; lines: { row: number; name: string; qty: number; stated: number | null; typed: boolean; source: CostSource }[]; stIng: number | null; stTotal: number | null; totalCell: Cell | null; perUnitCell: Cell; finalWeight: number | null };
  const rawSubs: RawSub[] = [];
  if (subGrid) {
    for (const card of findCards(subGrid)) {
      const { row, col } = card;
      const name = text(subGrid.cell(row, col + 1));
      const category = text(subGrid.cell(row, col + 3)).toUpperCase() === "CATEGORY" ? text(subGrid.cell(row, col + 4)) || null : null;
      const head = rowOf(subGrid, row, col, "INGREDIENT NAME");
      const end = head ? rowOf(subGrid, head, col, "FINAL WEIGHT") : null;
      if (!head || !end) { problems.push({ sheet: SHEETS.subRecipes, row, reason: `${name}: card has no ingredient table or no final weight row` }); continue; }
      const lines: RawSub["lines"] = [];
      for (let r = head + 1; r < end; r++) {
        const ing = text(subGrid.cell(r, col));
        if (!ing) continue;
        const qty = num(subGrid.cell(r, col + 1));
        if (qty === null) { problems.push({ sheet: SHEETS.subRecipes, row: r, reason: `${name}: ${ing} has no amount` }); continue; }
        lines.push({ row: r, name: ing, qty, stated: num(subGrid.cell(r, col + 4)), typed: typedOver(subGrid, r, col + 4), source: costSource(subGrid, r, col + 3) });
      }
      const totalRow = rowOf(subGrid, end, col + 3, "TOTAL COST");
      rawSubs.push({
        row, col, name, category, lines,
        stIng: num(subGrid.cell(end, col + 4)),
        stTotal: totalRow ? num(subGrid.cell(totalRow, col + 4)) : null,
        totalCell: totalRow ? { row: totalRow, col: col + 4 } : null,
        // "COST / KG·L" sits under the amounts, its figure one to the right.
        perUnitCell: { row: end + 1, col: col + 2 },
        finalWeight: num(subGrid.cell(end, col + 1)),
      });
    }
  }

  const subByName = new Map<string, WorkbookSubRecipe>();
  const rawByName = new Map<string, RawSub>();
  for (const s of rawSubs) {
    const first = rawByName.get(key(s.name));
    if (first) problems.push({ sheet: SHEETS.subRecipes, row: s.row, reason: `${s.name}: a second card with this name (first on row ${first.row}); lines that name it use the first` });
    else rawByName.set(key(s.name), s);
  }
  const done = new Map<RawSub, WorkbookSubRecipe>();
  /** The card whose total or cost-per-unit cell this is. */
  const cardAt = (c: Cell): RawSub | null =>
    rawSubs.find((s) => (s.totalCell && s.totalCell.row === c.row && s.totalCell.col === c.col) || (s.perUnitCell.row === c.row && s.perUnitCell.col === c.col)) ?? null;
  const costing = new Set<string>();

  const costSub = (raw: RawSub): WorkbookSubRecipe | null => {
    const k = key(raw.name);
    const already = done.get(raw);
    if (already) return already;
    if (costing.has(k)) { problems.push({ sheet: SHEETS.subRecipes, row: raw.row, reason: `${raw.name}: uses itself through another sub-recipe` }); return null; }
    costing.add(k);
    const lines: WorkbookLine[] = raw.lines.map((l) => {
      const p = byProduct.get(key(l.name));
      if (p) {
        const { lineCost } = calculateLineCost(l.qty, 0, p.costPerUnit);
        return { row: l.row, ingredient: l.name, qty: l.qty, unit: p.unit, kind: "product", costPerUnit: p.costPerUnit, lineCost, statedLineCost: l.stated, statedLineTyped: l.typed, statedCostSource: l.source };
      }
      const nested = rawByName.get(key(l.name));
      const s = nested ? costSub(nested) : null;
      if (s) {
        const { lineCost } = calculateLineCost(l.qty, 0, s.costPerUnit);
        return { row: l.row, ingredient: l.name, qty: l.qty, unit: null, kind: "sub-recipe", costPerUnit: s.costPerUnit, lineCost, statedLineCost: l.stated, statedLineTyped: l.typed, statedCostSource: l.source, card: { row: s.row, col: s.col } };
      }
      problems.push({ sheet: SHEETS.subRecipes, row: l.row, reason: `${raw.name}: ${l.name} is not in the ingredients list` });
      return { row: l.row, ingredient: l.name, qty: l.qty, unit: null, kind: "unresolved", costPerUnit: null, lineCost: null, statedLineCost: l.stated, statedLineTyped: l.typed, statedCostSource: l.source };
    });
    const ingredientCost = calculateRecipeTotalCost(lines.filter((l) => l.lineCost).map((l) => ({ lineCost: l.lineCost! })));
    const totalCost = calculateCostWithMargin(ingredientCost, subWaste);
    /*
     * The yield is the card's "Final Weight / Volume". It is usually the sum
     * of the amounts, but a kitchen that weighs what a reduction actually
     * comes to types the real figure over the sum, and that is the one the
     * cost per kilo has to be divided by. The sum is only the fallback.
     */
    const summed = raw.lines.reduce((s, l) => s.plus(l.qty), toDecimal(0));
    // Where the stated weight is only the sum of the amounts, it is that sum
    // added in binary floating point (0.2 + 0.1 + 0.3 = 0.6000000000000001),
    // so the decimal sum is used instead. Any real difference is a weight
    // somebody entered, typed or by a formula of their own, and it stands.
    const stated = raw.finalWeight;
    const yieldQty = stated !== null && stated > 0 && summed.minus(stated).abs().gt(1e-9) ? toDecimal(stated) : summed;
    const sub: WorkbookSubRecipe = {
      row: raw.row, col: raw.col, name: raw.name, category: raw.category, lines, yieldQty,
      ingredientCost, totalCost,
      costPerUnit: yieldQty.gt(0) ? totalCost.dividedBy(yieldQty) : toDecimal(0),
      statedIngredientCost: raw.stIng, statedTotalCost: raw.stTotal,
    };
    done.set(raw, sub);
    if (rawByName.get(k) === raw) subByName.set(k, sub);
    costing.delete(k);
    return sub;
  };
  const subRecipes = rawSubs.map(costSub).filter((s): s is WorkbookSubRecipe => s !== null);

  /*
   * The plates look a sub-recipe up by the name in the index sheet, which is
   * not always the card's own title ("House Sauce No. 1" against a
   * card headed "House Sauce 1"). The index's cost cell points at the
   * card, so the pointer, not the spelling, says which card a name means.
   */
  const subAlias = new Map<string, WorkbookSubRecipe>();
  const idx = grids.subRecipeIndex;
  if (idx?.ref) {
    for (let r = 1; r <= idx.rowCount; r++) {
      const alias = text(idx.cell(r, 2));
      if (!alias) continue;
      for (let c = 3; c <= idx.columnCount; c++) {
        const to = idx.ref(r, c);
        if (!to || to.sheet !== SHEETS.subRecipes) continue;
        const raw = cardAt(to);
        const hit = raw ? done.get(raw) : undefined;
        // The index can list one name twice, for two different cards. The
        // plates' VLOOKUP takes the first row, so the first one stands.
        if (hit) { if (!subAlias.has(key(alias))) subAlias.set(key(alias), hit); break; }
      }
    }
  }

  const plates = grids.plates;
  const plateWaste = plates ? wastePercent(plates) : 0;
  const dishes: WorkbookDish[] = [];
  if (plates) {
    for (const { row, col } of findCards(plates)) {
      const name = text(plates.cell(row, col + 1));
      const category = text(plates.cell(row + 1, col)) || null;
      const menuPrice = num(plates.cell(row + 1, col + 2));
      const head = rowOf(plates, row, col, "INGREDIENT /");
      const end = head ? rowOf(plates, head, col + 3, "INGREDIENT COST") : null;
      if (!head || !end) { problems.push({ sheet: SHEETS.plates, row, reason: `${name}: card has no ingredient table or no ingredient cost row` }); continue; }
      const lines: WorkbookLine[] = [];
      for (let r = head + 1; r < end; r++) {
        const ing = text(plates.cell(r, col));
        if (!ing) continue;
        const qty = num(plates.cell(r, col + 1));
        if (qty === null) { problems.push({ sheet: SHEETS.plates, row: r, reason: `${name}: ${ing} has no quantity` }); continue; }
        // By name, as the sheet's lookup does: the sub-recipe index first,
        // then the ingredients.
        const s = subAlias.get(key(ing)) ?? subByName.get(key(ing));
        const p = s ? undefined : byProduct.get(key(ing));
        const cpu = s ? s.costPerUnit : p ? p.costPerUnit : null;
        if (!cpu) {
          problems.push({ sheet: SHEETS.plates, row: r, reason: `${name}: ${ing} is neither a product nor a sub-recipe` });
          lines.push({ row: r, ingredient: ing, qty, unit: null, kind: "unresolved", costPerUnit: null, lineCost: null, statedLineCost: num(plates.cell(r, col + 4)), statedLineTyped: typedOver(plates, r, col + 4), statedCostSource: costSource(plates, r, col + 3) });
          continue;
        }
        const { lineCost } = calculateLineCost(qty, 0, cpu);
        lines.push({ row: r, ingredient: ing, qty, unit: p?.unit ?? null, kind: s ? "sub-recipe" : "product", costPerUnit: cpu, lineCost, statedLineCost: num(plates.cell(r, col + 4)), statedLineTyped: typedOver(plates, r, col + 4), statedCostSource: costSource(plates, r, col + 3), card: s ? { row: s.row, col: s.col } : undefined });
      }
      const ingredientCost = calculateRecipeTotalCost(lines.filter((l) => l.lineCost).map((l) => ({ lineCost: l.lineCost! })));
      const totalCost = calculateCostWithMargin(ingredientCost, plateWaste);
      const totalRow = rowOf(plates, end, col + 3, "TOTAL COST INCL");
      const pctRow = rowOf(plates, end, col + 3, "FOOD COST %");
      dishes.push({
        row, col, name, category, menuPrice, lines, ingredientCost, totalCost,
        foodCostPercent: menuPrice && menuPrice > 0 ? calculateFoodCostPercent(totalCost, menuPrice) : null,
        statedIngredientCost: num(plates.cell(end, col + 4)),
        statedTotalCost: totalRow ? num(plates.cell(totalRow, col + 4)) : null,
        statedFoodCostPercent: pctRow ? (() => { const v = num(plates.cell(pctRow, col + 4)); return v === null ? null : v * 100; })() : null,
      });
    }
  }

  return {
    products, subRecipes, dishes,
    params: { subRecipeWastePercent: subWaste, plateWastePercent: plateWaste },
    problems,
  };
}
