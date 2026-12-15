// INC-001. A briefing is written on the daily log and shows on My day.
// Who may write and who reads which outlet's are proved in test 175.
import { expect, test } from "@playwright/test";

test("a briefing written on the daily log is on My day", async ({ page }) => {
  const special = `E2E special ${Date.now()}`;
  await page.goto("/daily-log");
  const card = page.getByTestId("briefings");
  await card.getByRole("button", { name: "Write a briefing" }).click();
  await expect(card.getByRole("button", { name: "Save briefing" })).toBeDisabled();
  await card.getByLabel("Service").fill(`E2E ${Date.now()}`);
  await card.getByLabel("Specials").fill(special);
  await card.getByLabel("Off tonight").fill("Lamb shoulder");
  await card.getByRole("button", { name: "Save briefing" }).click();
  await expect(card.getByTestId("briefing").filter({ hasText: special })).toContainText("Off tonight: Lamb shoulder");

  await page.goto("/my-day");
  await expect(page.getByText(`Specials: ${special}`)).toBeVisible();

  await page.goto("/daily-log");
  page.once("dialog", (d) => void d.accept());
  await page.getByTestId("briefing").filter({ hasText: special }).getByRole("button", { name: "Delete briefing" }).click();
  await expect(page.getByTestId("briefing").filter({ hasText: special })).toHaveCount(0);
});
