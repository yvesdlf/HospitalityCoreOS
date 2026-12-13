// ---------------------------------------------------------------------------
// ALG-006: the allergen matrix says when it needs re-issuing (0186, 0187)
// ---------------------------------------------------------------------------
// Route-intercepted: an issue is a record that cannot be deleted, so a test
// that wrote one would change every later run. The notice to the chefs and
// the matrix state are proved in 123.
// ---------------------------------------------------------------------------
import { test, expect } from "@playwright/test";

test("a matrix with changed dishes says to re-issue it, and marking it issued is recorded", async ({ page }) => {
  let issued = false;
  await page.route(/\/rest\/v1\/rpc\/allergen_matrix_state/, (route) => route.fulfill({ json: issued
    ? { last_issued_at: "2026-12-13T09:00:00Z", last_issued_by: "demo@culinarycore.local", changed_since_issue: [] }
    : { last_issued_at: "2026-12-01T09:00:00Z", last_issued_by: "owner@x", changed_since_issue: ["Mains 09", "Soups 02"] } }));
  await page.route(/\/rest\/v1\/allergen_matrix_issues/, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    issued = true;
    await route.fulfill({ status: 201, json: [] });
  });

  await page.goto("/allergen-matrix");
  const banner = page.getByTestId("matrix-issue");
  await expect(banner).toContainText("Needs re-issuing", { timeout: 15_000 });
  await expect(banner).toContainText("Mains 09, Soups 02");
  await expect(banner).toContainText("2026-12-01");
  await banner.getByRole("button", { name: "Mark as issued" }).click();
  await expect(banner).toContainText("Current: issued on 2026-12-13 by demo@culinarycore.local");
  expect(issued).toBe(true);
});
