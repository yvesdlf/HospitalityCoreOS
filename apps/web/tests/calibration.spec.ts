// ---------------------------------------------------------------------------
// AST-005: the calibration due list, and a failed check is told as one
// ---------------------------------------------------------------------------
// Pass, fail and the incident are the database's (supabase/tests/128). This
// checks the screen puts a failed probe first and says what the database
// said. The due list and the insert are intercepted: a check is a ledger
// row and is never deleted.
// ---------------------------------------------------------------------------
import { test, expect } from "@playwright/test";

const due = (code: string, status: string, dueOn: string) => ({
  asset_id: `00000000-0000-4000-8000-0000000000${code.slice(-2)}`, org_id: "x", code, name: `Probe ${code}`,
  interval_days: 30, tolerance: 1, unit: "°C", method: "ICE_POINT",
  last_checked_on: status === "NEVER" ? null : "2026-12-01", last_passed: status !== "FAILED",
  last_incident_id: null, due_on: dueOn, status,
});

test("a failed probe is listed first, and recording a failure says an incident was raised", async ({ page }) => {
  await page.route(/\/rest\/v1\/calibration_due\?/, (route) => route.fulfill({ json: [
    due("PR-01", "OK", "2026-12-31"), due("PR-02", "FAILED", "2026-12-31"), due("PR-03", "OVERDUE", "2026-12-10"),
  ] }));
  let sent: any = null;
  await page.route(/\/rest\/v1\/calibrations\?/, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    sent = route.request().postDataJSON();
    await route.fulfill({ status: 201, json: { id: "c1", passed: false } });
  });

  await page.goto("/maintenance");
  await page.getByRole("tab", { name: "Calibration" }).click({ timeout: 15_000 });
  const rows = page.getByTestId("calibration-row");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("PR-02");
  await expect(rows.nth(0)).toContainText("failed");
  await expect(rows.nth(1)).toContainText("overdue");

  await rows.nth(1).getByRole("button", { name: "Record a check" }).click();
  await expect(page.getByLabel("Reference (°C)")).toHaveValue("0");
  await page.getByLabel("It read (°C)").fill("2.4");
  await page.getByRole("button", { name: "Record" }).click();
  await expect(page.getByText("Failed: a serious incident has been raised")).toBeVisible();
  expect(sent).toMatchObject({ method: "ICE_POINT", reference_value: 0, reading: 2.4 });
  expect(sent.tolerance).toBeUndefined();
});
