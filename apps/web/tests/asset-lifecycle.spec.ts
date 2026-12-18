import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

// AST-007 + AST-008. The Lifecycle tab shows each asset's whole-life cost,
// a useful life in years and months can be set (0273), and the depreciation
// CSV follows it. The gates
// on the figures are proved in test 164; the arithmetic in the engine's test.

test("a useful life is set and the depreciation schedule exports", async ({ page }) => {
  await page.goto("/maintenance");
  await page.getByRole("tab", { name: "Lifecycle" }).click();
  const row = page.locator('tr[data-asset="CK-03"]');
  await expect(row).toContainText("Deep fryer");

  await row.getByRole("button", { name: "Depreciation for Deep fryer" }).click();
  await page.getByLabel("Useful life: years").fill("3");
  await page.getByLabel("and months").fill("6");
  await page.getByLabel("Residual value").fill("2000000");
  await page.getByLabel("Method", { exact: true }).selectOption("STRAIGHT_LINE");
  await page.locator("form").getByRole("button", { name: "Save", exact: true }).click();
  await expect(row).toContainText("of 3 y 6 m");
  await expect(row).not.toContainText("(default)");

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Depreciation CSV" }).click(),
  ]);
  const csv = readFileSync((await download.path())!, "utf8");
  // 14,000,000 less 2,000,000 over 42 months: 3,428,571.43 a year, and a
  // six-month last year that lands on the residual. The seed commissions the
  // fryer a fixed number of days before today, so the dates move; this used
  // to pin 2 August 2025 and went red three days after it was written.
  const d = '"\\d{4}-\\d{2}-\\d{2}"';
  expect(csv).toMatch(new RegExp(`"CK-03","Deep fryer","Straight line","1",${d},${d},"14000000.00","3428571.43","3428571.43","10571428.57",""`));
  expect(csv).toMatch(new RegExp(`"CK-03","Deep fryer","Straight line","4 \\(6 months\\)",${d},${d},"3714285.71","1714285.71","12000000.00","2000000.00",""`));
});

test("an asset with no life of its own takes its category's default, and the venue can change it", async ({ page }) => {
  await page.goto("/maintenance");
  await page.getByRole("tab", { name: "Lifecycle" }).click();
  const defaults = page.getByTestId("depreciation-defaults");
  await expect(defaults.locator('tr[data-category="COOKING"]')).toContainText("8 y");
  await expect(defaults.locator('tr[data-category="*"]')).toContainText("Anything else");
  await expect(page.getByTestId("disposal-history")).toContainText("Disposal and write-off history");
});
