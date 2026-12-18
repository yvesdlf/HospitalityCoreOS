import { expect, test } from "@playwright/test";

// LOG-008. The calendar, the search and the same-weekday comparison on the
// daily log. The reads are fed known answers; what they return to whom is
// proved in test 171, and the arithmetic in log-compare.test.ts.

test("a day is found by searching, and set beside the same weekday", async ({ page }) => {
  await page.route(/\/rest\/v1\/rpc\/daily_log_history/, (route) => route.fulfill({ json: [
    { on_date: "2026-11-02", log_id: "l1", status: "SUBMITTED", covers: 100, net_sales: "4000", weather: null, note_count: 0 },
    { on_date: "2026-11-09", log_id: "l2", status: "SUBMITTED", covers: 120, net_sales: "4400", weather: null, note_count: 0 },
    { on_date: "2026-11-30", log_id: "l3", status: "DRAFT", covers: 132, net_sales: null, weather: null, note_count: 1 },
  ] }));
  await page.route(/\/rest\/v1\/rpc\/daily_log_search/, (route) => route.fulfill({ json: [
    { on_date: "2026-11-09", log_id: "l2", found_in: "Note", excerpt: "The walk-in alarm went off at nine" },
  ] }));

  await page.goto("/daily-log?date=2026-11-30");
  const history = page.getByTestId("log-history");
  await expect(history.getByTestId("compare-Covers")).toContainText("132 against 110 average (+20.0 %)");
  await expect(history.getByTestId("compare-Covers")).toContainText("2 of 4 weeks had no figure");
  await expect(history.getByTestId("compare-Net sales")).toContainText("not known or not shown");
  await expect(history.getByRole("button", { name: "2026-11-09: submitted" })).toBeVisible();
  await expect(history.getByRole("button", { name: "2026-11-30: draft" })).toHaveAttribute("aria-current", "date");

  await history.getByRole("textbox", { name: "Search the log" }).fill("alarm");
  await history.getByRole("button", { name: "Search" }).click();
  const hit = history.getByTestId("log-search-hit");
  await expect(hit).toContainText("walk-in alarm");
  await hit.getByRole("button", { name: "2026-11-09" }).click();
  await expect(page).toHaveURL(/date=2026-11-09/);
});
