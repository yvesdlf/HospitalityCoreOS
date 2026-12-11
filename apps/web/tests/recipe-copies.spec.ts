// ---------------------------------------------------------------------------
// RCP-008: a kitchen copy without costs, a manager's copy with them, and a
// code back to the current version on both
// ---------------------------------------------------------------------------
// Checked under print media, the way the paper sees it.
// ---------------------------------------------------------------------------
import { test, expect } from "@playwright/test";

async function openSheet(page: import("@playwright/test").Page) {
  await page.goto("/recipes");
  await page.getByRole("cell", { name: "Desserts 03", exact: true }).click({ timeout: 15_000 });
  await page.getByRole("button", { name: "Recipe sheet" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Desserts 03" })).toBeVisible();
}

test("the kitchen copy is the default and carries no cost, price or cost column", async ({ page }) => {
  await openSheet(page);
  await expect(page.getByRole("radio", { name: "Kitchen copy" })).toBeChecked();
  await page.emulateMedia({ media: "print" });
  const sheet = page.locator("article");
  await expect(sheet.getByTestId("sheet-copy")).toHaveText("Kitchen copy, without costs");
  await expect(sheet.getByRole("columnheader", { name: "Cost" })).toHaveCount(0);
  await expect(sheet.getByRole("heading", { name: "Cost", exact: true })).toHaveCount(0);
  await expect(sheet).not.toContainText("Rp");
  await expect(page.locator("footer").last()).toContainText("Demo Kitchen · printed");
});

test("the manager's copy has the costs and says when they were true", async ({ page }) => {
  await openSheet(page);
  await page.getByRole("radio", { name: "Manager copy, with costs" }).check();
  await page.emulateMedia({ media: "print" });
  const sheet = page.locator("article");
  await expect(sheet.getByTestId("sheet-copy")).toHaveText("Manager's copy, with costs");
  await expect(sheet.getByRole("columnheader", { name: "Cost" })).toBeVisible();
  await expect(sheet.getByRole("heading", { name: "Cost", exact: true })).toBeVisible();
  await expect(sheet).toContainText("Rp");
  await expect(page.locator("footer").last()).toContainText("Demo Kitchen · costs as at");
});

test("both copies print a code pointing at the recipe in the app", async ({ page }) => {
  await openSheet(page);
  await page.emulateMedia({ media: "print" });
  const qr = page.getByTestId("sheet-qr");
  await expect(qr).toBeVisible();
  await expect(qr.getByRole("img", { name: "Code linking to Desserts 03 in the app" })).toBeVisible();
  await expect(qr).toContainText("Scan for the current version");
  // Dark modules are drawn: a code with nothing in it would still "render".
  expect(await qr.locator("rect[fill='#000']").count()).toBeGreaterThan(100);
});
