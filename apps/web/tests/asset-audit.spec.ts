import { expect, test } from "@playwright/test";

// AST-011. The walk-round on screen: start, mark, record a find, close.
// What the database allows, and what closing changes, is proved in test 166.
// Nothing is marked "found elsewhere" here, so the demo register is not moved.

test("an asset audit is walked and closed, with the unchecked reported apart", async ({ page }) => {
  await page.goto("/maintenance");
  await page.getByRole("tab", { name: "Audit" }).click();
  // A run that failed halfway leaves its audit open; finish it first.
  const close = page.getByRole("button", { name: "Close audit" });
  if (await close.isVisible().catch(() => false)) {
    await close.click();
    await expect(page.getByRole("button", { name: "Start audit" })).toBeVisible();
  }
  await page.getByLabel("New audit").fill(`T-e2e audit ${Date.now()}`);
  await page.getByRole("button", { name: "Start audit" }).click();

  const summary = page.getByTestId("audit-summary");
  await expect(summary).toContainText("0 found, 0 found elsewhere, 0 missing");
  await page.locator('tr[data-line="CK-01"]').getByRole("button", { name: "Found" }).click();
  await expect(page.locator('tr[data-line="CK-01"]')).toContainText("Found");
  await page.locator('tr[data-line="CK-02"]').getByRole("button", { name: "Missing" }).click();
  await expect(summary).toContainText("1 found, 0 found elsewhere, 1 missing");
  await expect(summary).toContainText("50 % of what was checked was found.");

  await page.getByLabel("Found, not on the register").fill("T-e2e sous-vide bath");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(summary).toContainText("1 found that are not on the register");
  await expect(page.getByText("will be reported as not checked, not as missing")).toBeVisible();
  await expect(page.getByText("Request its disposal as lost, or find it")).toBeVisible();

  await page.getByRole("button", { name: "Close audit" }).click();
  await expect(page.getByRole("button", { name: "Start audit" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Missing" })).toHaveCount(0);
});
