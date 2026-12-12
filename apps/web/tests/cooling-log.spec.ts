// ---------------------------------------------------------------------------
// HAC-005: cooling batches count down to their next reading (0185)
// ---------------------------------------------------------------------------
// Route-intercepted: a cooling log cannot be deleted, so a test that wrote
// one would leave it for every later run. The database's rules (a missed
// stage is a breach, who and when are stamped) are proved in 122.
// ---------------------------------------------------------------------------
import { test, expect } from "@playwright/test";

const iso = (minutesFromNow: number) => new Date(Date.now() + minutesFromNow * 60_000).toISOString();

test("an overdue batch is shown first and red; a reading is recorded against the stage that is due", async ({ page }) => {
  const posted: { url: string; body: unknown }[] = [];
  await page.route(/\/rest\/v1\/cooling_status\?/, (route) => route.fulfill({ json: [
    { cooling_log_id: "c-ok", product_description: "T-Rice", start_temperature_c: 80, started_at: iso(-60),
      started_by_email: "chef@x", finished_at: null, next_stage: "TWO_HOUR", next_due_at: iso(60), overdue: false,
      last_temperature_c: null, breach: false, breach_detail: null, corrective_action: null },
    { cooling_log_id: "c-late", product_description: "T-Stock", start_temperature_c: 85, started_at: iso(-420),
      started_by_email: "chef@x", finished_at: null, next_stage: "SIX_HOUR", next_due_at: iso(-60), overdue: true,
      last_temperature_c: 18, breach: true, breach_detail: null, corrective_action: null },
  ] }));
  await page.route(/\/rest\/v1\/cooling_(readings|logs)/, async (route) => {
    const req = route.request();
    if (req.method() === "GET") return route.continue();
    posted.push({ url: req.url(), body: req.postDataJSON() });
    await route.fulfill({ status: 201, json: [{ id: "x" }] });
  });

  await page.goto("/hygiene");
  await page.getByRole("tab", { name: "Cooling" }).click({ timeout: 15_000 });
  const batches = page.getByTestId("cooling-open");
  await expect(batches).toHaveCount(2);
  await expect(batches.first()).toContainText("T-Stock");
  await expect(batches.first()).toContainText(/Final reading 1 h 0[01] min overdue/);
  await expect(batches.nth(1)).toContainText(/First-stage reading due in (59 min|1 h 00 min)/);

  await batches.first().getByLabel("Final reading °C").fill("4");
  await batches.first().getByRole("button", { name: "Record" }).click();
  await expect.poll(() => posted.length).toBe(1);
  expect(posted[0].body).toEqual({ cooling_log_id: "c-late", stage: "SIX_HOUR", temperature_c: 4 });

  await batches.first().getByRole("button", { name: "Finish" }).click();
  await batches.first().getByLabel(/What was done/).fill("T-discarded");
  await batches.first().getByRole("button", { name: "Finish cooling" }).click();
  await expect.poll(() => posted.length).toBe(2);
  expect(posted[1].body).toMatchObject({ corrective_action: "T-discarded" });
});
