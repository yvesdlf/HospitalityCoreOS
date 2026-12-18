// Reopening an approved count (0265). The count list is a fixture and the
// call is caught, so the demo counts are untouched. Who may, that a posted
// count is final and the ledger kept, is proved in test 186.
import { expect, test } from "@playwright/test";

test("an approved count is reopened with a reason", async ({ page }) => {
  let reopened = false;
  await page.route(/\/rest\/v1\/stocktakes\?/, (route) => route.fulfill({ json: [{
    id: "st-1", reference: "T-REOPEN", kind: "FULL", status: reopened ? "COUNTING" : "APPROVED", count_mode: "BLIND",
    location_id: null, snapshot_at: new Date().toISOString(), note: null,
    submitted_by_email: reopened ? null : "a@x", approved_by_email: reopened ? null : "b@x", posted_at: null,
  }] }));
  await page.route(/\/rest\/v1\/stocktake_variance\?/, (route) => route.fulfill({ json: [] }));
  let sent: Record<string, unknown> | null = null;
  await page.route(/\/rest\/v1\/rpc\/reopen_stocktake/, async (route) => {
    sent = route.request().postDataJSON(); reopened = true;
    await route.fulfill({ status: 204, body: "" });
  });
  page.on("dialog", (d) => void d.accept("The freezer was missed"));
  await page.goto("/stocktake");
  await page.getByRole("button", { name: "Reopen", exact: true }).click({ timeout: 15_000 });
  await expect(page.getByText("Count reopened")).toBeVisible();
  expect(sent).toEqual({ p_stocktake: "st-1", p_reason: "The freezer was missed" });
  await expect(page.getByRole("button", { name: "Post to stock" })).toHaveCount(0);
});
