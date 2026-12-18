// INS-004: the role tiles say what is waiting, and say "not shared" rather
// than 0 for a section the reader cannot see. Counts are a fixture; the
// gates and defaults are proved in test 192.
import { expect, test } from "@playwright/test";

test("the kitchen and people tiles show the reader's counts", async ({ page }) => {
  await page.route(/\/rest\/v1\/rpc\/my_screen_layout/, (route) => route.fulfill({ json: [{ items: ["kitchen", "people"], source: "ROLE" }] }));
  await page.route(/\/rest\/v1\/rpc\/dashboard_counts/, (route) => route.fulfill({ json: {
    leave_to_decide: null, corrections_to_decide: null, certificates_lapsing: null, on_shift_now: null,
    checks_overdue: 2, checks_open_today: 6, breaches_today: 0, dishes_to_sign_off: 1, incidents_open: 0,
  } }));
  await page.goto("/");
  const kitchen = page.getByTestId("tile-kitchen");
  await expect(kitchen.getByRole("link", { name: /Food-safety checks overdue/ })).toContainText("2", { timeout: 15_000 });
  await expect(kitchen.getByRole("link", { name: /Breaches today/ })).toContainText("None");
  await expect(page.getByTestId("tile-people").getByRole("link", { name: /Leave to decide/ })).toContainText("Not shared with you");
  await expect(page.getByText("2 of 8 sections, in your role's default.")).toBeVisible();
});
