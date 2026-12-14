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

// The sink is installed at start-up: an uncaught error on any page is posted
// to client_errors. The insert is caught and answered, so nothing is written.
test("an uncaught error is sent to the venue's own crash list", async ({ page }) => {
  await page.goto("/recipes");
  await expect(page.getByRole("heading", { name: "Recipes" }).first()).toBeVisible({ timeout: 15_000 });
  const posted = page.waitForRequest((r) => r.method() === "POST" && /\/rest\/v1\/client_errors/.test(r.url()));
  await page.route(/\/rest\/v1\/client_errors/, (route) => route.fulfill({ status: 201, body: "" }));
  await page.evaluate(() => setTimeout(() => { throw new Error("T-crash for chef@demo.test"); }, 0));
  const body = (await posted).postDataJSON();
  const row = Array.isArray(body) ? body[0] : body;
  expect(row.message).toContain("T-crash for [email]");
  expect(row.where_seen).toBe("window");
  expect(row.path).toBe("/recipes");
});
