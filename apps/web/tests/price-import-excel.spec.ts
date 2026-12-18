import { expect, test } from "@playwright/test";
import ExcelJS from "exceljs";

// SUP-003: a supplier's Excel price list is matched and previewed like a CSV,
// with nothing written until it is applied.
test("an Excel price list is matched and previewed, with nothing applied", async ({ page }) => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Price list");
  ws.addRow(["Name", "Unit cost"]);
  ws.addRow(["Meat item 056", 99000000]);
  ws.addRow(["Not a product we stock", 12.5]);
  const buffer = Buffer.from(await wb.xlsx.writeBuffer());

  await page.goto("/products");
  await expect(page.getByText(/^[1-9]\d* products$/)).toBeVisible({ timeout: 15_000 });
  let wrote = false;
  page.on("request", (r) => { if (r.method() === "PATCH" && /\/rest\/v1\/product/.test(r.url())) wrote = true; });

  await page.setInputFiles('input[aria-label="Supplier price list (CSV or Excel)"]', {
    name: "supplier-list.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer,
  });
  await expect(page.getByTestId("cascade-preview")).toBeVisible({ timeout: 10_000 });
  // The unmatched row is reported by line, not dropped.
  await expect(page.getByText("Not a product we stock")).toBeVisible();
  expect(wrote).toBe(false);
});
