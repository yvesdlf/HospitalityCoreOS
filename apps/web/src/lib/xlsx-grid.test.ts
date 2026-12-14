import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { cellText, readFirstSheetRows } from "./xlsx-grid";
import { parseNumber } from "./csv";

describe("a workbook read as a price list (SUP-003)", () => {
  it("keeps a decimal from reading as a thousand", () => {
    expect(parseNumber(cellText(1.234))).toBe(1.234);
    expect(parseNumber(cellText(-12.5))).toBe(-12.5);
    expect(parseNumber(cellText(1234))).toBe(1234);
    expect(parseNumber(cellText(0.125))).toBe(0.125);
  });

  it("reads the first sheet's rows as text, formulas as their results", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Prices");
    ws.addRow(["Name", "Unit cost"]);
    ws.addRow(["Meat item 056", 1.234]);
    ws.addRow(["Fish item 001", { formula: "2*3", result: 6 }]);
    const buf = await wb.xlsx.writeBuffer();
    const rows = await readFirstSheetRows(buf as ArrayBuffer);
    expect(rows).toEqual([["Name", "Unit cost"], ["Meat item 056", "1.2340"], ["Fish item 001", "6"]]);
  });
});
