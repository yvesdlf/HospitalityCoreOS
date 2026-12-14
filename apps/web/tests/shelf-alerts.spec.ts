import { expect, test } from "@playwright/test";

// SRF-005: the production page lists batches to use soon and those past their
// use-by. The states are the database's (proved in 141); served from a
// fixture here, so nothing is made.
test("batches near or past their use-by are listed, expired first in words", async ({ page }) => {
  let asked = "";
  await page.route(/\/rest\/v1\/prep_shelf_life/, (route) => {
    asked = decodeURIComponent(route.request().url());
    return route.fulfill({
      json: [
        { production_record_id: "r1", item_name: "T-Short salad", quantity_made: 2, unit: "kg",
          made_at: "2026-12-01T10:00:00Z", use_by: "2026-12-03", state: "EXPIRED" },
        { production_record_id: "r2", item_name: "T-Week sauce", quantity_made: 1, unit: "l",
          made_at: "2026-12-07T10:00:00Z", use_by: "2026-12-14", state: "USE_SOON" },
      ],
    });
  });
  await page.goto("/production");
  const panel = page.getByTestId("shelf-alerts");
  await expect(panel).toBeVisible({ timeout: 15_000 });
  await expect(panel.getByTestId("shelf-alert")).toHaveText([
    "Expired: T-Short salad, 2 kg, use by 2026-12-03",
    "Use soon: T-Week sauce, 1 l, use by 2026-12-14",
  ]);
  await expect(panel).toContainText("1169/2011");
  // Fresh batches are not asked for at all.
  expect(asked).toContain("state=in.(USE_SOON,EXPIRED)");
});
