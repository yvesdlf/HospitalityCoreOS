import { expect, test } from "@playwright/test";

// INT-002: an administrator adds a signed webhook and sees what was sent.
// Endpoints and deliveries come from fixtures; the new endpoint is caught on
// its way out, so nothing is written.
test("an administrator adds a webhook, reads its secret, and sees deliveries", async ({ page }) => {
  let posted: any = null;
  await page.route(/\/rest\/v1\/webhook_endpoints/, async (route) => {
    if (route.request().method() === "POST") {
      posted = route.request().postDataJSON();
      return route.fulfill({ status: 201, body: "" });
    }
    return route.fulfill({ json: [
      { id: "e1", url: "https://books.example.test/hook", events: ["purchase_order.approved"], description: "Accounts", active: true },
    ] });
  });
  await page.route(/\/rest\/v1\/webhook_deliveries/, (route) => route.fulfill({ json: [
    { id: "d1", endpoint_id: "e1", event: "purchase_order.approved", status: "FAILED", attempts: 5, response_code: 503, last_error: "HTTP 503", created_at: "2026-12-14T08:00:00Z" },
  ] }));
  await page.route(/\/rest\/v1\/rpc\/webhook_secret/, (route) => route.fulfill({ json: "a".repeat(64) }));

  await page.goto("/administration");
  await page.getByRole("tab", { name: /Webhooks/ }).click();
  await expect(page.getByTestId("webhook-endpoint")).toContainText("A purchase order is approved");
  await expect(page.getByTestId("webhook-delivery")).toContainText("Gave up");

  await page.getByRole("button", { name: "Show secret" }).click();
  await expect(page.getByTestId("webhook-secret")).toHaveText("a".repeat(64));

  const add = page.getByRole("button", { name: "Add webhook" });
  await page.getByLabel("Address (https only)").fill("http://insecure.example.test");
  await page.getByLabel("Stock falls below its reorder point").check();
  await expect(add).toBeDisabled();
  await page.getByLabel("Address (https only)").fill("https://stock.example.test/in");
  await add.click();
  await expect.poll(() => posted).not.toBeNull();
  expect(posted).toMatchObject({ url: "https://stock.example.test/in", events: ["stock.below_reorder"] });
});
