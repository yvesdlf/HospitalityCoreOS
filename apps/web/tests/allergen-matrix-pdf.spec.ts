// ---------------------------------------------------------------------------
// ALG-005: the allergen matrix as a printed menu document
// ---------------------------------------------------------------------------
// The PDF is the browser's own "save as PDF" from the print stylesheet, as
// every other document here (lib/report-export.ts says why), so this checks
// what print media shows. Issuing is intercepted: an issue cannot be deleted.
// ---------------------------------------------------------------------------
import { test, expect } from "@playwright/test";

test("on paper the matrix says whose it is and what it covers, and lays out by allergen too", async ({ page }) => {
  await page.goto("/allergen-matrix");
  await expect(page.getByRole("heading", { name: "Allergen matrix" })).toBeVisible({ timeout: 15_000 });

  await page.emulateMedia({ media: "print" });
  const header = page.getByTestId("matrix-print-header");
  await expect(header).toBeVisible();
  await expect(header).toContainText("Demo Kitchen · Allergen information");
  await expect(header).toContainText(/\d+ dishes on the menu/);
  await expect(page.getByLabel("Search the matrix")).toBeHidden();
  await page.emulateMedia({ media: "screen" });
  await expect(header).toBeHidden();

  await page.getByLabel("Layout").selectOption("allergen");
  await expect(page.getByTestId("matrix-by-allergen").getByRole("heading")).toHaveCount(14);
});

test("print and mark as issued records the issue before the print dialog opens", async ({ page }) => {
  let issued = false;
  await page.route(/\/rest\/v1\/allergen_matrix_issues/, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    issued = true;
    await route.fulfill({ status: 201, json: [] });
  });
  await page.goto("/allergen-matrix");
  await page.evaluate(() => { (window as any).__printedAfterIssue = null; });
  await page.exposeFunction("__wasIssued", () => issued);
  await page.evaluate(() => {
    window.print = async () => { (window as any).__printedAfterIssue = await (window as any).__wasIssued(); };
  });
  await page.getByRole("button", { name: "Print and mark as issued" }).click({ timeout: 15_000 });
  await expect.poll(() => page.evaluate(() => (window as any).__printedAfterIssue)).toBe(true);
});
