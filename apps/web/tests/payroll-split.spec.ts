// PPL-007: the payroll file splits hours (0266). The run and its lines come
// from fixtures, so nothing is built or logged against the demo venue; the
// split itself is proved in test 187.
import { expect, test } from "@playwright/test";

test("a run shows and downloads the hour split", async ({ page }) => {
  await page.route(/\/rest\/v1\/payroll_runs\?/, (route) => route.fulfill({ json: [{
    id: "run-1", period_from: "2026-11-01", period_to: "2026-11-30", status: "DRAFT", built_at: new Date().toISOString(),
    built_by_email: "a@x", exported_at: null, exported_by_email: null, supersedes_id: null, reason: null,
  }] }));
  await page.route(/\/rest\/v1\/rpc\/read_payroll_lines/, (route) => route.fulfill({ json: [{
    employee_number: "E-1", employee_name: "Nat Nights", business_unit_code: null, basis: "HOURLY", days_worked: 3,
    hours: 19, rate: 100, gross: 1900, open_punches: 0, corrections_applied: 0,
    ordinary_hours: 13, overtime_hours: 2, night_hours: 3.333, holiday_hours: 4,
  }] }));
  await page.route(/\/rest\/v1\/payroll_hour_rules\?/, (route) => route.fulfill({ json: null }));
  await page.goto("/people");
  await page.getByRole("tab", { name: /Payroll/ }).click({ timeout: 15_000 });
  await expect(page.getByTestId("hour-split")).toHaveText("2 overtime, 4 holiday, 3.333 at night");
  await expect(page.getByTestId("payroll-hour-rules")).toContainText("past 8 in a day");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download CSV" }).click()]);
  const text = await (await download.createReadStream()).toArray().then((b) => Buffer.concat(b).toString());
  expect(text.split(/\r?\n/)[0]).toContain('"ordinary hours","overtime hours","holiday hours","night hours"');
  expect(text.replace(/"/g, "")).toContain("19,13,2,4,3.333");
});
