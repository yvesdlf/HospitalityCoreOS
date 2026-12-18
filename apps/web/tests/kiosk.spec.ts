// PPL-004: the kiosk takes a number and PIN and says what happened. The punch
// is caught, so nobody is clocked in; PINs, lockout and photos are proved in
// test 191.
import { expect, test } from "@playwright/test";

test("a punch at the kiosk says who and when, and a wrong PIN says only that", async ({ page }) => {
  const sent: Record<string, unknown>[] = [];
  await page.route(/\/rest\/v1\/kiosk_settings\?/, (route) => route.fulfill({ json: null }));
  await page.route(/\/rest\/v1\/rpc\/kiosk_punch/, async (route) => {
    const body = route.request().postDataJSON();
    sent.push(body);
    await route.fulfill({ json: body.p_pin === "4821"
      ? { ok: true, action: "IN", first_name: "Wayan", at: new Date().toISOString() }
      : { ok: false, reason: "That employee number and PIN do not match" } });
  });
  await page.goto("/kiosk");
  const kiosk = page.getByTestId("kiosk");
  await kiosk.getByLabel("Employee number").fill("T-5", { timeout: 15_000 });
  await kiosk.getByLabel("PIN").fill("48a21");
  await expect(kiosk.getByLabel("PIN")).toHaveValue("4821");
  await kiosk.getByRole("button", { name: "Punch" }).click();
  await expect(page.getByRole("status")).toContainText("Good morning, Wayan. Clocked in at");
  expect(sent[0]).toMatchObject({ p_employee_number: "T-5", p_pin: "4821", p_photo_path: null });

  await page.waitForTimeout(6_500);
  await kiosk.getByLabel("Employee number").fill("T-5");
  await kiosk.getByLabel("PIN").fill("0000");
  await kiosk.getByRole("button", { name: "Punch" }).click();
  await expect(page.getByRole("status")).toHaveText("That employee number and PIN do not match");
});
