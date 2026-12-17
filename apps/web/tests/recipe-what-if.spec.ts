// RCP-007. A new price tried on a recipe changes the figures in the dialog
// and nothing else: closing it leaves the recipe as it was. The arithmetic
// is proved in recipe-what-if.test.
import { expect, test } from "@playwright/test";

test("a what-if price changes the dialog's figures and saves nothing", async ({ page }) => {
  let saved = false;
  page.on("request", (r) => { if (["PATCH", "POST"].includes(r.method()) && /\/rest\/v1\/(recipes|recipe_lines)/.test(r.url())) saved = true; });
  await page.goto("/recipes/d863abd3-42f6-5a96-9ffe-78ba2cc7a9de");
  await page.getByRole("button", { name: "What if" }).click();
  const dialog = page.getByRole("dialog");
  const first = dialog.getByTestId("what-if-line").first();
  const totals = dialog.getByTestId("what-if-totals");
  const before = await totals.innerText();
  await first.getByLabel(/^New price for /).fill("999");
  await expect(totals).not.toHaveText(before);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(saved).toBe(false);
});
