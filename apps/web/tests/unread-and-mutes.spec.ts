import { expect, test } from "@playwright/test";

// NOT-002: the unread count is in the navigation, "mark all read" clears it,
// and a person mutes a kind for themselves. The count comes from a fixture
// so the test does not depend on what the seed raised; every write is caught.
test("the badge counts unread, mark all read clears it, and a mute is saved", async ({ page }) => {
  let unread = 3;
  const writes: { method: string; url: string; body: any }[] = [];
  await page.route(/\/rest\/v1\/rpc\/my_unread_notifications/, (r) => r.fulfill({ json: unread }));
  await page.route(/\/rest\/v1\/notifications\?/, (r) => {
    if (r.request().method() === "PATCH") {
      writes.push({ method: "PATCH", url: r.request().url(), body: r.request().postDataJSON() });
      unread = 0;
      return r.fulfill({ status: 204, body: "" });
    }
    return r.fulfill({ json: [
      { id: "n1", kind: "PRICE_MOVED", subject: "T Price of flour moved", body: null, entity_type: null, entity_id: null,
        created_at: "2026-12-14T08:00:00Z", read_at: null, supplier_id: null },
    ] });
  });
  await page.route(/\/rest\/v1\/notification_preferences/, (r) => {
    if (r.request().method() === "GET") return r.fulfill({ json: [] });
    writes.push({ method: r.request().method(), url: r.request().url(), body: r.request().postDataJSON() });
    return r.fulfill({ status: 201, body: "" });
  });
  await page.route(/\/rest\/v1\/notification_kind_rules/, (r) => r.fulfill({ json: [
    { kind: "REQUEST_UNANSWERED", always_deliver: true },
  ] }));

  await page.goto("/messages");
  await expect(page.getByTestId("unread-badge")).toHaveText("3");

  await page.getByRole("button", { name: "Mark all read" }).click();
  await expect.poll(() => writes.find((w) => w.method === "PATCH")?.url ?? "").toContain("read_at=is.null");
  await expect(page.getByTestId("unread-badge")).toHaveCount(0);

  await page.getByRole("tab", { name: "What reaches me" }).click();
  const settings = page.getByTestId("my-notifications");
  await expect(settings.getByRole("checkbox", { name: "A request nobody answered" })).toBeDisabled();
  await settings.getByRole("checkbox", { name: "A supplier's price moved" }).click();
  await expect.poll(() => writes.find((w) => w.method === "POST")?.body).toMatchObject({
    kind: "PRICE_MOVED", channel_kind: "IN_APP", enabled: false,
  });

  // The mute reloads the settings; wait for it so the reload does not reset the times.
  await expect(settings.getByRole("checkbox", { name: "A supplier's price moved" })).toBeEnabled();
  await settings.getByLabel("From", { exact: true }).fill("23:00");
  await expect(settings.getByText("Give both times, or neither.")).toBeVisible();
  await settings.getByLabel("To", { exact: true }).fill("07:00");
  await settings.getByRole("button", { name: "Save quiet hours" }).click();
  await expect.poll(() => writes.filter((w) => w.method === "POST").map((w) => w.body))
    .toContainEqual(expect.objectContaining({ enabled: true, quiet_from: "23:00", quiet_to: "07:00" }));
});
