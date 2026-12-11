/**
 * Writes a small costing workbook laid out exactly like the venue's COGS
 * sheets, with made-up products, prices and dishes, and the golden master
 * the reconciliation reads. Nothing in either file comes from a real
 * workbook: the venue's figures stay out of a public repository.
 *
 *   pnpm --filter web make-generic-workbook
 *
 * Each formula cell carries the result Excel would cache, worked out here in
 * plain floating point the way the spreadsheet would — including the faults
 * the real workbook was found to have, one card each, so the import's
 * handling of every one of them has a fixture:
 *
 *   - a nested sub-recipe the sub-recipe sheet's lookup cannot see (it only
 *     searches the ingredients list), so its line is blank;
 *   - a SUM range one row too short;
 *   - a "Final Weight" typed over its SUM (the real yield after reducing);
 *   - a cost cell typed in rather than looked up;
 *   - a line formula multiplying another row's quantity;
 *   - a line naming something the workbook does not list;
 *   - a duplicated product and a duplicated card name;
 *   - a plate naming a sub-recipe by its index alias, not its card title.
 *
 * The tests' expected figures are written out by hand in the test file, not
 * read from here, so this script and the import cannot agree by accident.
 */
import ExcelJS from "exceljs";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

const OUT = resolve(process.cwd(), "tests/fixtures");
const wb = new ExcelJS.Workbook();
const colL = (n: number) => { let s = ""; for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const A = (r: number, c: number) => `${colL(c)}${r}`;
type V = string | number | null;
const put = (ws: ExcelJS.Worksheet, r: number, c: number, v: V | { formula: string; result: V }) => {
  ws.getCell(r, c).value = v === null ? null : (v as ExcelJS.CellValue);
};
const f = (formula: string, result: V) => ({ formula, result: result === null ? "" : result });

// ── Ingredients List ─────────────────────────────────────────────────────
const ALLERGENS = ["GLUTEN\n(Wheat/Rye/\nBarley/Oats)", "CRUSTACEANS", "EGGS", "FISH", "PEANUTS", "SOYA", "MILK /\nDAIRY", "TREE\nNUTS", "CELERY", "MUSTARD", "SESAME", "SULPHITES", "LUPIN", "MOLLUSCS"];
type P = { name: string; cat: string; unit: string; qty: number; price: number | null; used: number; marks?: Record<number, string> };
const products: P[] = [
  { name: "Generic Flour", cat: "Dry", unit: "KG", qty: 1, price: 20000, used: 1, marks: { 0: "●" } },
  { name: "Generic Butter", cat: "Dairy", unit: "KG", qty: 0.5, price: 40000, used: 1, marks: { 6: "●" } },
  { name: "Generic Onion", cat: "Produce", unit: "KG", qty: 1, price: 10000, used: 0.8 },
  { name: "Generic White Fish", cat: "Seafood", unit: "KG", qty: 1, price: 150000, used: 0.75, marks: { 3: "●" } },
  { name: "Generic Cream", cat: "Dairy", unit: "L", qty: 1, price: 60000, used: 1, marks: { 6: "●", 2: "M" } },
  { name: "Generic Herb", cat: "Produce", unit: "KG", qty: 0.1, price: 5000, used: 1 },
  { name: "Generic Lemon", cat: "Produce", unit: "KG", qty: 1, price: 30000, used: 1 },
  { name: "Generic Onion", cat: "Produce", unit: "KG", qty: 1, price: 99999, used: 1 }, // duplicate: first is kept
  { name: "Generic Salt", cat: "Dry", unit: "KG", qty: 1, price: null, used: 1 }, // no price: reported
];
const il = wb.addWorksheet("Ingredients List");
put(il, 1, 12, "● CONTAINS"); put(il, 1, 14, "M MAY CONTAIN"); put(il, 1, 16, "○ ABSENT");
["#", "ITEM NAME", "CATEGORY", "UNIT", "TOTAL QTY", "PROVIDER / SUPPLIER", "LOCAL PRICE IDR\n(incl. tax)", "PRICE PER UOM\nCLEAN", "PRICE PER\nKG / L", "%\nUSED", "NOTES", ...ALLERGENS]
  .forEach((h, i) => put(il, 2, i + 1, h));
const priceOf = new Map<string, number>();
products.forEach((p, i) => {
  const r = 3 + i;
  const per = p.price === null ? null : p.price / p.qty / p.used;
  if (per !== null && !priceOf.has(p.name)) priceOf.set(p.name, per);
  put(il, r, 1, i + 1); put(il, r, 2, p.name); put(il, r, 3, p.cat); put(il, r, 4, p.unit); put(il, r, 5, p.qty);
  put(il, r, 6, "Generic Supplier"); put(il, r, 7, p.price); put(il, r, 10, p.used);
  put(il, r, 8, f(`IFERROR((G${r}/E${r})/J${r},"")`, per)); put(il, r, 9, f(`IFERROR(H${r},"")`, per));
  ALLERGENS.forEach((_, k) => put(il, r, 12 + k, p.marks?.[k] ?? "○"));
});

// ── Food Sub Recipes ─────────────────────────────────────────────────────
type Line = { name: string; qty: number; costTyped?: number; qtyFrom?: number };
type Card = { name: string; cat: string; lines: Line[]; sumShort?: boolean; finalTyped?: number };
const SUB_WASTE = 0.05;
const subs: Card[] = [
  { name: "Generic Beurre Blanc", cat: "Sauce", lines: [{ name: "Generic Butter", qty: 0.2 }, { name: "Generic Onion", qty: 0.1 }, { name: "Generic Cream", qty: 0.3 }] },
  { name: "Generic Fish Velouté", cat: "Sauce", finalTyped: 0.5, lines: [{ name: "Generic White Fish", qty: 0.2 }, { name: "Generic Cream", qty: 0.3 }, { name: "Generic Onion", qty: 0.5 }] },
  { name: "Generic Herb Oil", cat: "Oil", lines: [{ name: "Generic Herb", qty: 0.05 }, { name: "Generic Beurre Blanc", qty: 0.1 }] },
  { name: "Generic Lemon Butter", cat: "Sauce", sumShort: true, lines: [{ name: "Generic Lemon", qty: 0.1 }, { name: "Generic Butter", qty: 0.2 }, { name: "Generic Herb", qty: 0.01 }] },
  { name: "Generic Saffron Glaze", cat: "Glaze", lines: [{ name: "Generic Butter", qty: 0.1 }, { name: "Generic Saffron", qty: 0.001 }] },
  { name: "Generic Beurre Blanc", cat: "Sauce", lines: [{ name: "Generic Butter", qty: 1 }] }, // second card, same name
];
const sr = wb.addWorksheet("Food Sub Recipes");
put(sr, 1, 1, "WASTE %"); put(sr, 1, 2, SUB_WASTE); put(sr, 1, 4, "FOOD SUB RECIPES — CALCULATION SHEET");
const subCells: { name: string; total: string; perUnit: string; perUnitValue: number }[] = [];
subs.forEach((card, i) => {
  const r0 = 3 + Math.floor(i / 2) * 27, c = i % 2 === 0 ? 4 : 11;
  put(sr, r0, c, "RECIPE"); put(sr, r0, c + 1, card.name); put(sr, r0, c + 3, "CATEGORY"); put(sr, r0, c + 4, card.cat);
  put(sr, r0 + 1, c, "SHELF LIFE:"); put(sr, r0 + 1, c + 1, 2); put(sr, r0 + 1, c + 2, "days");
  put(sr, r0 + 2, c, "Allergent:");
  ["INGREDIENT NAME", "AMOUNT\nKG / L / EA", "UNIT", "COST PER\nKG/L IDR", "TOTAL\nCOST IDR"].forEach((h, k) => put(sr, r0 + 3, c + k, h));
  const first = r0 + 4, last = r0 + 19;
  const totals: number[] = [];
  card.lines.forEach((l, k) => {
    const r = first + k;
    // The sub-recipe sheet looks names up in the ingredients list only.
    const cost = priceOf.get(l.name) ?? null;
    const lt = cost === null ? null : cost * l.qty;
    totals.push(lt ?? 0);
    put(sr, r, c, l.name); put(sr, r, c + 1, l.qty);
    put(sr, r, c + 3, f(`IF(ISNA(VLOOKUP(${A(r, c)},'Ingredients List'!$B$1:$J$1101,7,FALSE())),"",VLOOKUP(${A(r, c)},'Ingredients List'!$B$1:$J$1101,7,FALSE()))`, cost));
    put(sr, r, c + 4, f(`IFERROR(IF(OR(${A(r, c + 1)}="",${A(r, c + 3)}=""),"",${A(r, c + 3)}*${A(r, c + 1)}),"")`, lt));
  });
  const end = r0 + 20;
  const summedTo = card.sumShort ? first + card.lines.length - 2 : last;
  const ing = totals.slice(0, card.sumShort ? card.lines.length - 1 : undefined).reduce((a, b) => a + b, 0);
  const amount = card.lines.reduce((a, l) => a + l.qty, 0);
  put(sr, end, c, "Final Weight / Volume");
  put(sr, end, c + 1, card.finalTyped ?? f(`SUM(${A(first, c + 1)}:${A(last, c + 1)})`, amount));
  put(sr, end, c + 3, "INGREDIENT COST"); put(sr, end, c + 4, f(`IFERROR(SUM(${A(first, c + 4)}:${A(summedTo, c + 4)}),0)`, ing));
  const waste = ing * SUB_WASTE, total = ing + waste, yieldQ = card.finalTyped ?? amount;
  put(sr, end + 1, c + 1, "COST / KG·L"); put(sr, end + 1, c + 2, f(`IFERROR(${A(end + 4, c + 4)}/${A(end, c + 1)},0)`, total / yieldQ));
  put(sr, end + 1, c + 3, "5% WASTAGE IDR"); put(sr, end + 1, c + 4, f(`${A(end, c + 4)}*$B$1`, waste));
  put(sr, end + 2, c + 3, "TOTAL INCL. 5% WASTE"); put(sr, end + 2, c + 4, f(`SUM(${A(end, c + 4)}:${A(end + 1, c + 4)})`, total));
  put(sr, end + 3, c + 3, "NOTES / ADD-ON COST");
  put(sr, end + 4, c + 3, "TOTAL COST IDR (incl. 5% waste)"); put(sr, end + 4, c + 4, f(A(end + 2, c + 4), total));
  subCells.push({ name: card.name, total: A(end + 4, c + 4), perUnit: A(end + 1, c + 2), perUnitValue: total / yieldQ });
});

// ── SR Cost Index ────────────────────────────────────────────────────────
const ix = wb.addWorksheet("SR Cost Index");
["#", "SUB-RECIPE NAME", "CATEGORY", "YIELD", "TOTAL COST IDR\n(incl. 5% waste)", "COST PER KG / L", "SHELF LIFE\n(days)"].forEach((h, k) => put(ix, 2, k + 1, h));
// The plates call the beurre blanc by another name; the index's pointer is
// the only thing tying that name to the card.
const index = [
  { alias: "Generic White Wine Butter Sauce", card: 0 }, { alias: "Generic Fish Velouté", card: 1 },
  { alias: "Generic Herb Oil", card: 2 }, { alias: "Generic Lemon Butter", card: 3 },
];
const subPrice = new Map<string, number>();
index.forEach((x, k) => {
  const r = 3 + k, cell = subCells[x.card];
  subPrice.set(x.alias, cell.perUnitValue);
  put(ix, r, 1, k + 1); put(ix, r, 2, x.alias); put(ix, r, 3, subs[x.card].cat);
  put(ix, r, 5, f(`'Food Sub Recipes'!${cell.total}`, null)); put(ix, r, 6, f(`'Food Sub Recipes'!${cell.perUnit}`, cell.perUnitValue)); put(ix, r, 7, 2);
});

// ── Food Cost Per Plate ──────────────────────────────────────────────────
const PLATE_WASTE = 0.04;
type Dish = { name: string; section: string; price: number; lines: Line[] };
const dishes: Dish[] = [
  { name: "Generic Fish Plate", section: "Mains", price: 150000, lines: [{ name: "Generic White Fish", qty: 0.18 }, { name: "Generic White Wine Butter Sauce", qty: 0.05 }, { name: "Generic Lemon", qty: 0.02 }] },
  { name: "Generic Velouté Bowl", section: "Starters", price: 90000, lines: [{ name: "Generic Fish Velouté", qty: 0.25 }, { name: "Generic Onion", qty: 0.05 }] },
  { name: "Generic Herb Toast", section: "Starters", price: 50000, lines: [{ name: "Generic Flour", qty: 0.1, costTyped: 25000 }, { name: "Generic Herb", qty: 0.01 }] },
  { name: "Generic Lemon Tart", section: "Desserts", price: 60000, lines: [{ name: "Generic Flour", qty: 0.2 }, { name: "Generic Butter", qty: 0.1 }, { name: "Generic Lemon", qty: 0.05, qtyFrom: 0 }] },
  { name: "Generic Mystery Dish", section: "Mains", price: 80000, lines: [{ name: "Generic Flour", qty: 0.1 }, { name: "Generic Truffle", qty: 0.01 }] },
];
const pl = wb.addWorksheet("Food Cost Per Plate");
put(pl, 1, 1, "WASTE %"); put(pl, 1, 2, PLATE_WASTE); put(pl, 1, 4, "Inflation"); put(pl, 1, 5, 0.04); put(pl, 1, 6, "Margin"); put(pl, 1, 7, 0.24); put(pl, 1, 8, "Tax & Service"); put(pl, 1, 9, 1.21);
put(pl, 2, 4, "FOOD COST PER PLATE — CALCULATION SHEET");
const golden: unknown[] = [];
dishes.forEach((d, i) => {
  const r0 = 3 + Math.floor(i / 2) * 20, c = i % 2 === 0 ? 4 : 11;
  put(pl, r0, c, "RECIPE"); put(pl, r0, c + 1, d.name);
  put(pl, r0 + 1, c, d.section); put(pl, r0 + 1, c + 1, "MENU PRICE (IDR):"); put(pl, r0 + 1, c + 2, d.price);
  ["PRICE + 21% TAX &\nSERVICE (IDR)", "COST %", "GROSS\nPROFIT IDR", "GROSS\nPROFIT %"].forEach((h, k) => put(pl, r0 + 2, c + 1 + k, h));
  ["INGREDIENT / SUB-RECIPE", "QTY KG/L/EA", "UNIT", "COST IDR", "LINE TOTAL IDR"].forEach((h, k) => put(pl, r0 + 4, c + k, h));
  const first = r0 + 5, last = r0 + 13;
  const lines = d.lines.map((l, k) => {
    const r = first + k;
    const looked = subPrice.get(l.name) ?? priceOf.get(l.name) ?? null;
    const cost = l.costTyped ?? looked;
    const qtyUsed = l.qtyFrom === undefined ? l.qty : d.lines[l.qtyFrom].qty;
    const qtyCell = l.qtyFrom === undefined ? A(r, c + 1) : A(first + l.qtyFrom, c + 1);
    const lt = cost === null ? null : cost * qtyUsed;
    put(pl, r, c, l.name); put(pl, r, c + 1, l.qty);
    put(pl, r, c + 3, l.costTyped ?? f(`IF(ISNA(VLOOKUP(${A(r, c)},'SR Cost Index'!$B$3:$F$103,5,FALSE())),IF(ISNA(VLOOKUP(${A(r, c)},'Ingredients List'!$B$1:$J$1101,7,FALSE())),"",VLOOKUP(${A(r, c)},'Ingredients List'!$B$1:$J$1101,7,FALSE())),VLOOKUP(${A(r, c)},'SR Cost Index'!$B$3:$F$103,5,FALSE()))`, cost));
    put(pl, r, c + 4, f(`IFERROR(IF(OR(${qtyCell}="",${A(r, c + 3)}=""),"",${A(r, c + 3)}*${qtyCell}),"")`, lt));
    return { ingredient: l.name, qty: l.qty, unit: "KG", costPerUnit: cost, lineTotal: lt };
  });
  const end = r0 + 14;
  const ing = lines.reduce((a, l) => a + (l.lineTotal ?? 0), 0);
  const waste = ing * PLATE_WASTE, total = ing + waste, pct = total / d.price;
  put(pl, end, c, "Allergent:"); put(pl, end, c + 3, "INGREDIENT COST"); put(pl, end, c + 4, f(`IFERROR(SUM(${A(first, c + 4)}:${A(last, c + 4)}),0)`, ing));
  put(pl, end + 1, c, "Notes / plating:"); put(pl, end + 1, c + 3, "WASTE ALLOWANCE IDR"); put(pl, end + 1, c + 4, f(`${A(end, c + 4)}*$B$1`, waste));
  put(pl, end + 2, c + 3, "TOTAL COST INCL. WASTE"); put(pl, end + 2, c + 4, f(`SUM(${A(end, c + 4)}:${A(end + 1, c + 4)})`, total));
  put(pl, end + 3, c + 3, "FOOD COST % (vs. menu price)"); put(pl, end + 3, c + 4, f(`IFERROR(${A(end + 2, c + 4)}/${A(r0 + 1, c + 2)},0)`, pct));
  put(pl, end + 4, c + 3, "TOTAL COST IDR (incl. waste)"); put(pl, end + 4, c + 4, f(A(end + 2, c + 4), total));
  golden.push({ name: d.name, section: d.section, menuPrice: d.price, statedCostPercent: pct, statedIngredientCost: ing, statedWasteAllowance: waste, statedTotalCost: total, lines });
});

await wb.xlsx.writeFile(resolve(OUT, "generic-cogs.xlsx"));
writeFileSync(resolve(OUT, "generic-cogs-golden.json"), JSON.stringify({
  source: "generic-cogs.xlsx (made up by scripts/make-generic-cogs-workbook.ts)",
  note: "Golden master for the cost engine, laid out as the venue's COGS workbook is, with invented products, prices and dishes. Generic Lemon Tart carries a line formula that multiplies another row's quantity, and is expected to diverge.",
  params: { subRecipeWastePercent: SUB_WASTE * 100, wastePercent: PLATE_WASTE * 100, inflationPercent: 4, marginPercent: 24, taxMultiplier: 1.21 },
  dishes: golden,
}, null, 1) + "\n");
console.log("wrote tests/fixtures/generic-cogs.xlsx and generic-cogs-golden.json");
