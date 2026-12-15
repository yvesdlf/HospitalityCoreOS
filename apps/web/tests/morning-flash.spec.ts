import { expect, test } from "@playwright/test";

// INS-005 + LOG-009. The morning flash can be scheduled from Reports, and a
// schedule for it is saved as "flash". What it contains, and that it shows
// each reader only what they may read, is proved in test 163.

test("the morning flash can be scheduled each day", async ({ page }) => {
  let posted: Record<string, unknown> | null = null;
  await page.route(/\/rest\/v1\/report_schedules/, (route) => {
    const req = route.request();
    if (req.method() === "POST") {
      posted = JSON.parse(req.postData() ?? "{}");
      return route.fulfill({ status: 201, json: [] });
    }
    return route.fulfill({ json: [] });
  });
  await page.goto("/reports");
  await page.getByRole("button", { name: "Schedules" }).click();
  await page.getByLabel("Report", { exact: true }).selectOption({ label: "Morning flash" });
  await page.getByRole("button", { name: "Add schedule" }).click();
  await expect.poll(() => posted).not.toBeNull();
  expect(posted).toMatchObject({ report_key: "flash", cadence: "DAILY" });
});
