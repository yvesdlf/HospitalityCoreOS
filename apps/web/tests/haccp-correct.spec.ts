// ---------------------------------------------------------------------------
// A food-safety reading is corrected with a reason (0259)
// ---------------------------------------------------------------------------
// Route-intercepted, as haccp-countersign.spec: a record cannot be deleted, so
// a test that wrote one would leave it for every later run. Who may correct,
// and that the old reading is kept, are proved in test 181. This checks that
// the dialog sends the corrected reading as a number and gives the reason.
// ---------------------------------------------------------------------------
import { test, expect } from "@playwright/test";

test("a verified reading is corrected with a reason, and a number stays a number", async ({ page }) => {
  await page.route(/\/rest\/v1\/haccp_records\?/, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: [{
      id: "r-1", form_id: "f", covers_date: "2026-12-11", shift: null, location: null,
      values: { "Core temperature": 52 }, breach: true, breach_detail: "T-low", corrective_action: "T-reheated",
      completed_by_email: "chef@culinarycore.local", verified_by_email: "gm@culinarycore.local",
    }] });
  });
  let sent: Record<string, unknown> | null = null;
  await page.route(/\/rest\/v1\/rpc\/correct_haccp_record/, async (route) => {
    sent = route.request().postDataJSON();
    await route.fulfill({ status: 204, body: "" });
  });
  await page.goto("/hygiene");
  await page.getByRole("tab", { name: /Records/ }).click({ timeout: 15_000 });
  const row = page.getByRole("row").filter({ hasText: "T-low" });
  await row.getByRole("button", { name: "Correct" }).click();
  await page.getByLabel("Core temperature").fill("75");
  await expect(page.getByRole("button", { name: "Correct the record" })).toBeDisabled();
  await page.getByLabel("Why it is being corrected").fill("Typed 52 for 75");
  await page.getByRole("button", { name: "Correct the record" }).click();
  await expect(page.getByText("Record corrected")).toBeVisible();
  expect(sent).toMatchObject({ p_record: "r-1", p_values: { "Core temperature": 75 }, p_corrective_action: "T-reheated", p_reason: "Typed 52 for 75" });
});
