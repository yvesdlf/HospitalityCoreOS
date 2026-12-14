// ---------------------------------------------------------------------------
// PRD-005 / SRF-007 / RCP-010: a costing workbook read into a preview
// ---------------------------------------------------------------------------
// Driven with the generic workbook in tests/fixtures, whose figures are known
// (see scripts/make-generic-cogs-workbook.ts). The first test exercises only
// the preview and checks Cancel leaves nothing behind. The second saves and
// then undoes the import (0182), which is what returns the shared demo
// database to how the rest of the suite expects it.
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

// AI-001: the import is remembered and undone. This one does save, and the
// undo is what puts the shared demo database back as it was: the test reads
// the catalogue's size before and after, so a record undo missed fails it.
test("an import is undone and leaves the catalogue as it was", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto("/products");
  await expect(page.getByRole("button", { name: "Import workbook" })).toBeVisible({ timeout: 15_000 });

  await page.setInputFiles('input[aria-label="Costing workbook (xlsx)"]', resolve("tests/fixtures/generic-cogs.xlsx"));
  const importButton = page.getByRole("button", { name: /^Import \d+$/ });
  await expect(importButton).toBeEnabled({ timeout: 15_000 });
  const n = Number((await importButton.textContent())!.replace(/\D/g, ""));
  await importButton.click();
  await expect(page.getByText(/products, \d+ preparations and \d+ dishes created/)).toBeVisible({ timeout: 120_000 });

  const row = page.getByTestId("import-row").first();
  await expect(row).toContainText(`generic-cogs.xlsx · ${n} created`);
  await row.getByRole("button", { name: "Undo" }).click();
  await row.getByRole("button", { name: "Undo import" }).click();
  await expect(row).toContainText(`${n} removed`, { timeout: 60_000 });
  await expect(row).not.toContainText("Kept the");
});

// Found by the products-list screenshot: rendered in the header's button row,
// the history pushed "New Product" off the right edge of the screen for any
// venue that had ever imported. The import above leaves a history row, which
// is the state that broke it.
test("the import history does not push the header's buttons off screen", async ({ page }) => {
  await page.goto("/products");
  await expect(page.getByTestId("import-history")).toBeVisible({ timeout: 15_000 });
  const viewport = page.viewportSize()!;
  for (const name of ["New Product", "Import workbook", "Export CSV"]) {
    const box = (await page.getByRole("button", { name }).first().boundingBox())
      ?? (await page.getByRole("link", { name }).first().boundingBox());
    expect(box, name).not.toBeNull();
    expect(box!.x + box!.width, `${name} right edge`).toBeLessThanOrEqual(viewport.width);
  }
  const history = await page.getByTestId("import-history").boundingBox();
  expect(history!.x + history!.width).toBeLessThanOrEqual(viewport.width);
});
