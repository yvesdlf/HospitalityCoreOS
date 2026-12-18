import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

// AST-007 + AST-008. The Lifecycle tab shows each asset's whole-life cost,
// a useful life can be set, and the depreciation CSV follows it. The gates
// on the figures are proved in test 164; the arithmetic in the engine's test.

test("a useful life is set and the depreciation schedule exports", async ({ page }) => {
  await page.goto("/maintenance");
  await page.getByRole("tab", { name: "Lifecycle" }).click();
  const row = page.locator('tr[data-asset="CK-03"]');
  await expect(row).toContainText("Deep fryer");

  await row.getByRole("button", { name: "Depreciation for Deep fryer" }).click();
  await page.getByLabel("Useful life (years)").fill("4");
  await page.getByLabel("Residual value").fill("2000000");
  await page.getByLabel("Method").selectOption("STRAIGHT_LINE");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(row).toContainText("of 4 y");

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Depreciation CSV" }).click(),
  ]);
  const csv = readFileSync((await download.path())!, "utf8");
  // 14,000,000 less 2,000,000 over 4 years is 3,000,000 a year from 2 August 2025.
  expect(csv).toContain('"CK-03","Deep fryer","Straight line","1","2025-08-02","2026-08-01","14000000.00","3000000.00","3000000.00","11000000.00",""');
  expect(csv).toContain('"CK-03","Deep fryer","Straight line","4","2028-08-02","2029-08-01","5000000.00","3000000.00","12000000.00","2000000.00",""');
  // An asset with no life set is listed with why, not dropped.
  expect(csv).toMatch(/"CK-01","Six-burner range",.*"Not scheduled: no useful life set"/);
});
