// SUP-005. The scorecard shows fill and price variance beside the rest, each
// with what it was counted from. The arithmetic and which orders count are
// proved in tests 51 and 177; this feeds a known row and checks the reading.
import { expect, test } from "@playwright/test";

test("the scorecard says how many lines came short and at another price", async ({ page }) => {
  await page.route(/\/rest\/v1\/supplier_scorecard/, (route) => route.fulfill({ json: [{
    supplier_id: "s1", supplier_name: "E2E Short-Co", window_days: 180,
    deliveries_scored: 6, late: 0, late_percent: 0, worst_days_late: 0, lateness_flagged: false,
    quantity_received: 100, quantity_rejected: 0, rejected_percent: 0, quality_flagged: false,
    price_changes: 0, price_rises: 0, average_move_percent: null,
    invoices: null, in_argument: null, argued_percent: null, credit_notes: null, paperwork_flagged: null,
    concerns: 1, thin_evidence: false, components_measured: 4,
    fill_lines_scored: 3, lines_short: 1, fill_percent: 66.7, fill_flagged: true, lines_at_another_price: 1,
  }] }));
  await page.goto("/suppliers");
  await page.getByRole("tab", { name: "Scorecard" }).click();
  const row = page.getByRole("row").filter({ hasText: "E2E Short-Co" });
  await expect(row).toContainText("1 of 3");
  await expect(row).toContainText("short");
  await expect(row.getByTestId("price-variance")).toHaveText("1 line booked at another price");
});
