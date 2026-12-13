// ---------------------------------------------------------------------------
// CST-007: two kept days compared, showing only what moved
// ---------------------------------------------------------------------------
// That a snapshot is daily, complete and never changed is the database's
// (supabase/tests/130). The list and the comparison are answered here so the
// figures are fixed; nothing is written.
// ---------------------------------------------------------------------------
import { test, expect } from "@playwright/test";

const row = (o: Partial<Record<string, unknown>>) => ({
  item_type: "dish", item_id: crypto.randomUUID(), name: "", cost_from: null, cost_to: null, change: null,
  change_percent: null, food_cost_from: null, food_cost_to: null, in_from: true, in_to: true, ...o,
});

test("comparing two days lists what moved, appeared or went, and leaves out what stood still", async ({ page }) => {
  await page.route(/\/rest\/v1\/cost_snapshots\?/, (route) => route.fulfill({ json: [
    { id: "s2", taken_on: "2026-12-12", taken_at: "2026-12-12T00:03:00Z", taken_by: "schedule" },
    { id: "s1", taken_on: "2026-11-12", taken_at: "2026-11-12T00:03:00Z", taken_by: "schedule" },
  ] }));
  let asked: any = null;
  await page.route(/\/rest\/v1\/rpc\/compare_cost_snapshots/, async (route) => {
    asked = route.request().postDataJSON();
    await route.fulfill({ json: [
      row({ name: "Lamb shank", cost_from: 40000, cost_to: 46000, change: 6000, change_percent: 15, food_cost_from: 28, food_cost_to: 32.2 }),
      row({ name: "Soup of the day", cost_from: 9000, cost_to: 9000, change: 0, change_percent: 0 }),
      row({ name: "New tart", cost_to: 12000, in_from: false }),
      row({ item_type: "product", name: "Butter", cost_from: 120, cost_to: 150, change: 30, change_percent: 25 }),
    ] });
  });

  await page.goto("/food-cost");
  const card = page.getByTestId("cost-snapshots");
  await expect(card).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => asked).toEqual({ p_from: "s1", p_to: "s2" });
  const rows = card.getByTestId("snapshot-row");
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: "Lamb shank" })).toContainText("+15");
  await expect(rows.filter({ hasText: "New tart" })).toContainText("not there");
  await expect(card).not.toContainText("Soup of the day");

  await card.getByLabel("Show").selectOption("product");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Butter");
});
