// ---------------------------------------------------------------------------
// A printed recipe sheet carries the dish's name and the venue's, and ends
// where its content ends
// ---------------------------------------------------------------------------
// The print stylesheet hid every <header>, so every sheet printed untitled:
// the name showed on screen and vanished on paper. The footer named the old
// product, not the kitchen. Checked under print media, the way paper sees it.
// ---------------------------------------------------------------------------
import { test, expect } from "@playwright/test";

test("on paper the sheet has its title and the venue, and the app's own header is gone", async ({ page }) => {
  await page.goto("/recipes");
  await page.getByRole("cell", { name: "Desserts 03", exact: true }).click({ timeout: 15_000 });
  await page.getByRole("button", { name: "Recipe sheet" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Desserts 03" })).toBeVisible();

  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("heading", { level: 1, name: "Desserts 03" })).toBeVisible();
  await expect(page.locator("footer").last()).toContainText("Demo Kitchen · costs as at");
  await expect(page.locator("footer").last()).not.toContainText("CulinaryCoreOS");
  await expect(page.getByRole("button", { name: "Print" })).toBeHidden();
  await expect(page.getByRole("button", { name: /Search/ })).toBeHidden();
});
