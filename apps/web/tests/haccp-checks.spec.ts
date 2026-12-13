// ---------------------------------------------------------------------------
// HAC-002: today's checks come from frequency and shifts, and a missed one
// stays on the list (0191)
// ---------------------------------------------------------------------------
// Today's tasks are real: opening the page generates them, which the hourly
// timer would do anyway. Their statuses are set in the response, one missed
// and the rest due, so the run does not depend on the time of day. Nothing is recorded: a record cannot be deleted.
// ---------------------------------------------------------------------------
import { test, expect } from "@playwright/test";

test("today's checks are listed by shift, a missed one is kept apart, and filling one in carries its shift", async ({ page }) => {
  await page.route(/\/rest\/v1\/haccp_task_status/, async (route) => {
    const response = await route.fetch();
    const rows = (await response.json()) as any[];
    // Statuses forced so the run does not depend on the time of day: after
    // 15:00 the real morning checks would already be missed.
    const shiftRows = rows.filter((r) => r.shift_name)
      .map((r, i) => ({ ...r, status: i === 0 ? "MISSED" : "DUE", record_id: null }));
    const byId = new Map(shiftRows.map((r) => [r.id, r]));
    await route.fulfill({ response, json: rows.map((r) => byId.get(r.id) ?? r) });
  });

  await page.goto("/hygiene");
  const panel = page.getByTestId("checks-panel");
  await expect(panel).toBeVisible({ timeout: 15_000 });
  await expect(panel).toContainText("Today's checks");
  await expect(panel.getByTestId("check-due").filter({ hasText: "Morning" }).first()).toBeVisible();
  await expect(panel.getByTestId("check-due").filter({ hasText: "Evening" }).first()).toBeVisible();
  await expect(panel.getByText(/Missed in the last week \(1\)/)).toBeVisible();

  const evening = panel.getByTestId("check-due").filter({ hasText: "Evening" }).first();
  await evening.getByRole("button", { name: "Fill in" }).click();
  await expect(page.getByLabel("Shift")).toHaveValue("Evening");
});
