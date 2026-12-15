import { expect, test } from "@playwright/test";

// AST-010. Who may ask and who may decide is proved in test 165; this is
// the screen: a request is made and withdrawn, and somebody else's request
// is approved with what it fetched.

async function openAsset(page: import("@playwright/test").Page, name: string) {
  await page.goto("/maintenance");
  await page.getByRole("tab", { name: /^Assets/ }).click();
  await page.getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("heading", { name: "Disposal" })).toBeVisible();
}

test("a disposal is asked for with a reason, and the person who asked waits", async ({ page }) => {
  await openAsset(page, "Grease trap");
  await expect(page.getByRole("button", { name: "Request disposal" })).toBeDisabled();
  await page.getByLabel("How").selectOption("SCRAPPED");
  await page.getByLabel("Why").fill("T-e2e corroded through");
  await page.getByRole("button", { name: "Request disposal" }).click();
  await expect(page.getByText("Waiting for somebody else to decide.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve disposal" })).toHaveCount(0);
  await page.getByRole("button", { name: "Withdraw" }).click();
  await expect(page.getByRole("button", { name: "Request disposal" })).toBeVisible();
});

test("somebody else's request is approved with what it fetched", async ({ page }) => {
  let decided: Record<string, unknown> | null = null;
  await page.route(/\/rest\/v1\/asset_disposals\?/, (route) => route.fulfill({ json: [{
    id: "d1", asset_id: "x", method: "SOLD", reason: "Replaced by the new one", status: "REQUESTED",
    requested_by: "someone-else", requested_by_email: "chef@venue.test", requested_at: new Date().toISOString(),
    decided_by_email: null, decided_at: null, decision_note: null,
  }] }));
  await page.route(/\/rest\/v1\/rpc\/decide_asset_disposal/, (route) => {
    decided = JSON.parse(route.request().postData() ?? "{}");
    return route.fulfill({ status: 204, body: "" });
  });
  await openAsset(page, "Ice machine");
  await expect(page.getByText("asked by chef@venue.test")).toBeVisible();
  await expect(page.getByRole("button", { name: "Turn down" })).toBeDisabled();
  await page.getByLabel("What it fetched").fill("1500000");
  await page.getByRole("button", { name: "Approve disposal" }).click();
  await expect.poll(() => decided).toMatchObject({ p_disposal: "d1", p_approve: true, p_proceeds: "1500000" });
});
