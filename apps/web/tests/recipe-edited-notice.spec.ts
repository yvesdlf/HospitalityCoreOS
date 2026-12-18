import { expect, test } from "@playwright/test";

// AUD-006. The notice that somebody else changed your recipe opens the
// recipe. Who gets it, and when, is proved in test 162.

test("a notice that your recipe was changed opens the recipe", async ({ page }) => {
  await page.route(/\/rest\/v1\/notifications\?/, (route) =>
    route.request().method() === "GET"
      ? route.fulfill({ json: [{
          id: "n1", org_id: "o", kind: "RECIPE_EDITED", subject: "chef@x changed your recipe T-Ceviche",
          body: "chef@x changed method of T-Ceviche. The recipe's history shows each change.",
          entity_type: "recipe", entity_id: "11111111-1111-4111-8111-111111111111",
          supplier_id: null, created_at: new Date().toISOString(), read_at: null,
        }] })
      : route.continue());
  await page.goto("/messages");
  const row = page.getByRole("listitem").filter({ hasText: "changed your recipe T-Ceviche" });
  await expect(row).toContainText("recipe edited");
  await expect(row.getByRole("link", { name: "Open" })).toHaveAttribute("href", "/recipes/11111111-1111-4111-8111-111111111111");
});
