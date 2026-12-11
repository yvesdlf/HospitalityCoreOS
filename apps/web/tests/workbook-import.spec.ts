// ---------------------------------------------------------------------------
// PRD-005 / SRF-007 / RCP-010: a costing workbook read into a preview
// ---------------------------------------------------------------------------
// Driven with the generic workbook in tests/fixtures, whose figures are known
// (see scripts/make-generic-cogs-workbook.ts). Only the preview is exercised:
// saving would add a few dozen records to the shared demo database that the
// rest of the suite reads, and the save path is the same create calls every
// other import uses. Cancel is checked to leave nothing behind.
// ---------------------------------------------------------------------------
import { resolve } from "node:path";
import { test, expect } from "@playwright/test";

test("a costing workbook is previewed before anything is created", async ({ page }) => {
  await page.goto("/products");
  await expect(page.getByRole("button", { name: "Import workbook" })).toBeVisible({ timeout: 15_000 });

  await page.setInputFiles('input[aria-label="Costing workbook (xlsx)"]', resolve("tests/fixtures/generic-cogs.xlsx"));

  await expect(page.getByText(/generic-cogs\.xlsx — nothing has been created yet/)).toBeVisible({ timeout: 15_000 });
  // The fixture's deliberate faults: rows that cannot import are listed, not dropped.
  await expect(page.getByRole("alert")).toContainText("will not be imported");
  await expect(page.getByRole("cell", { name: "Generic Fish Plate" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Import \d+$/ })).toBeEnabled();

  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByText(/nothing has been created yet/)).toHaveCount(0);
});
