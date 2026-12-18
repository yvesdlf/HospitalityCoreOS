import { expect, test } from "@playwright/test";

// NOT-001: a venue marks which job roles make their holder the duty manager.
// The save is caught on its way out; routing is proved in 142.
test("a job role is marked as duty manager", async ({ page }) => {
  let sent: any = null;
  await page.route(/\/rest\/v1\/job_roles\?id=eq\./, (route) => {
    if (route.request().method() !== "PATCH") return route.continue();
    sent = route.request().postDataJSON();
    return route.fulfill({ status: 200, json: { id: "x" } });
  });
  await page.goto("/administration");
  await page.getByRole("tab", { name: /Hiring/ }).click();
  const card = page.getByTestId("duty-manager-roles");
  await expect(card).toBeVisible({ timeout: 15_000 });
  const first = card.getByRole("checkbox").first();
  const was = await first.isChecked();
  await first.click();
  await expect.poll(() => sent).toEqual({ is_duty_manager: !was });
  await expect(first).toBeChecked({ checked: !was });
});
