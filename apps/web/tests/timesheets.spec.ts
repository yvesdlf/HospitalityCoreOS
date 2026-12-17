// PPL-006. A week's timesheet shows worked against rostered and is approved
// from the Attendance tab. That approving locks the week, and that nobody
// signs their own, is proved in test 179; this feeds known rows.
import { expect, test } from "@playwright/test";

test("a week is approved from the timesheet, and then shows as approved", async ({ page }) => {
  // The page asks for staff and attendance at once, so the attendance answer
  // waits for the first person on the staff list.
  let first: { id: string } | null = null;
  let gotFirst: () => void = () => {};
  const firstKnown = new Promise<void>((r) => { gotFirst = r; });
  await page.route(/\/rest\/v1\/employees\?/, async (route) => {
    const response = await route.fetch();
    const rows = await response.json();
    if (Array.isArray(rows) && rows.length) { first = rows[0]; gotFirst(); }
    await route.fulfill({ response, json: rows });
  });
  await page.route(/\/rest\/v1\/attendance\?/, async (route) => { await firstKnown; return route.fulfill({ json: first ? [{
    employee_id: first.id, shift_id: null, effective_in: new Date().toISOString(), effective_out: new Date().toISOString(), hours: 7.5, corrected: false,
  }] : [] }); });
  await page.route(/\/rest\/v1\/shifts\?/, (route) => route.fulfill({ json: [] }));
  let approved = false;
  await page.route(/\/rest\/v1\/time_corrections\?/, (route) => route.fulfill({ json: [] }));
  await page.route(/\/rest\/v1\/timesheet_approvals/, (route) => {
    if (route.request().method() === "POST") { approved = true; return route.fulfill({ status: 201, json: [] }); }
    return route.fulfill({ json: approved && first ? [{ employee_id: first.id, week_start: "x", hours: 7.5, approved_by_email: "demo@x", approved_at: "t", revoked_at: null }] : [] });
  });

  await page.goto("/people");
  await page.getByRole("tab", { name: /Attendance/ }).click();
  const row = page.getByTestId("timesheet-row").first();
  await expect(row).toContainText("7.50");
  await expect(row).toContainText("+7.50");
  await row.getByRole("button", { name: "Approve week" }).click();
  await expect(page.getByText("Week approved and locked")).toBeVisible();
  expect(approved).toBe(true);
});
