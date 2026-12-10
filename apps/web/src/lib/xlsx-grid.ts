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
