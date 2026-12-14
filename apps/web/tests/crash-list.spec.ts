import { expect, test } from "@playwright/test";

// PLT-009: administrators read crashes from the venue's own database.
test("an administrator reads the crash list under Administration", async ({ page }) => {
  await page.route(/\/rest\/v1\/client_errors/, (route) =>
    route.fulfill({
      json: [{
        id: "c1", occurred_at: "2026-12-14T02:00:00Z", message: "updateRecipe failed: [email]",
        where_seen: "page /recipes", correlation_id: "6f1c-test", path: "/recipes/[number]", user_id: "u",
      }],
    }));
  await page.goto("/administration");
  await page.getByRole("tab", { name: /Crashes/ }).click();
  const row = page.getByTestId("crash-row");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("updateRecipe failed: [email]");
  await expect(row).toContainText("6f1c-test");
  await expect(page.getByText("Nothing is sent to an outside service.")).toBeVisible();
});
