// ---------------------------------------------------------------------------
// A workbook sheet as the plain grid the import planners read (engine/
// cogs-workbook.ts). Values are what the workbook last calculated: a formula
// cell gives its cached result, never the formula.
// ---------------------------------------------------------------------------
import type ExcelJS from "exceljs";
import type { CellValue, Grid, WorkbookGrids } from "@/engine/cogs-workbook";

function valueOf(v: ExcelJS.CellValue): CellValue {
  if (v === null || v === undefined) return null;
  if (typeof v === "number" || typeof v === "string") return v;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    if ("richText" in v) return v.richText.map((t) => t.text).join("");
    if ("result" in v) {
      const r = (v as { result?: unknown }).result;
      if (r === undefined || r === null || (typeof r === "object" && r !== null && "error" in r)) return null;
      return typeof r === "number" || typeof r === "string" ? r : null;
    }
    if ("text" in v) return String((v as { text: unknown }).text);
  }
  return null;
}

// 'Food Sub Recipes'!H27, Sheet!$H$27, or a bare H27 on the same sheet
const REF = /^(?:(?:'([^']+)'|([A-Za-z0-9_ ]+))!)?\$?([A-Z]{1,3})\$?(\d+)$/;
const colNumber = (letters: string) => [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);

export function gridOf(ws: ExcelJS.Worksheet): Grid {
  return {
    rowCount: ws.rowCount,
    columnCount: ws.columnCount,
    cell: (r, c) => valueOf(ws.getRow(r).getCell(c).value),
    isFormula: (r, c) => {
      const v = ws.getRow(r).getCell(c).value;
      return !!v && typeof v === "object" && ("formula" in v || "sharedFormula" in v);
    },
    ref: (r, c) => {
      const v = ws.getRow(r).getCell(c).value as { formula?: string } | null;
      const m = v && typeof v === "object" && typeof v.formula === "string" ? REF.exec(v.formula.trim()) : null;
      return m ? { sheet: m[1] ?? m[2] ?? ws.name, row: Number(m[4]), col: colNumber(m[3]) } : null;
    },
  };
}

/** Load the four sheets the planner knows, from the file's bytes. */
export async function readCogsWorkbook(data: ArrayBuffer): Promise<WorkbookGrids> {
  const { default: Excel } = await import("exceljs");
  const wb = new Excel.Workbook();
  await wb.xlsx.load(data);
  const sheet = (name: string) => {
    const ws = wb.getWorksheet(name);
    return ws ? gridOf(ws) : undefined;
  };
  return {
    ingredients: sheet("Ingredients List"),
    subRecipes: sheet("Food Sub Recipes"),
    plates: sheet("Food Cost Per Plate"),
    subRecipeIndex: sheet("SR Cost Index"),
  };
}

/**
 * A cell as the text a CSV of the same sheet would carry, for the planners
 * that read CSV (SUP-003).
 *
 * A number is the trap. parseNumber reads "1.234" as one thousand two hundred
 * and thirty-four, because that is what a European price list means by it. A
 * workbook cell holding 1.234 means one point two three four, so a number
 * that would read as a grouped thousand gets a trailing zero: "1.2340" can
 * only be read one way.
 */
export function cellText(v: CellValue): string {
  if (v === null) return "";
  if (typeof v === "number") {
    const s = String(v);
    return /^-?\d{1,3}\.\d{3}$/.test(s) ? `${s}0` : s;
  }
  return String(v);
}

/** The first sheet with anything on it, as rows of text. */
export async function readFirstSheetRows(data: ArrayBuffer): Promise<string[][]> {
  const { default: Excel } = await import("exceljs");
  const wb = new Excel.Workbook();
  await wb.xlsx.load(data);
  const ws = wb.worksheets.find((w) => w.rowCount > 0);
  if (!ws) return [];
  const grid = gridOf(ws);
  const rows: string[][] = [];
  for (let r = 1; r <= grid.rowCount; r++) {
    const row: string[] = [];
    for (let c = 1; c <= grid.columnCount; c++) row.push(cellText(grid.cell(r, c)));
    rows.push(row);
  }
  return rows;
}
