import { expect, test } from "@playwright/test";

// INC-003. An incident is reported, given an owner, refused a close without
// saying what was done, then closed. Who sees which kind, and the photo
// rules, are proved in tests 46 and 173.

test("an incident is reported, owned and closed with what was done", async ({ page }) => {
  const summary = `Cold soup at table 4 ${Date.now()}`;
  await page.goto("/incidents");
  await page.getByRole("button", { name: "Report an incident" }).click();
  await page.getByLabel("What happened, in a line").fill(summary);
  await page.getByLabel("Guest name").fill("A guest");
  await page.getByRole("button", { name: "Record it" }).click();

  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: summary })).toBeVisible();
  await expect(dialog.getByText("No photographs.")).toBeVisible();

  await dialog.getByRole("button", { name: "Close incident" }).click();
  await expect(page.getByText("Name who owns the follow-up. Say what was done.")).toBeVisible();

  await dialog.getByLabel("Follow-up owner").selectOption({ index: 1 });
  await dialog.getByLabel("What was done").fill("Replaced the soup and checked the hot cupboard");
  await dialog.getByRole("button", { name: "Close incident" }).click();
  await expect(dialog.getByText(/^Closed /)).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(page.getByTestId("incident-row").filter({ hasText: summary })).toHaveCount(0);
  await page.getByLabel("Show").selectOption("ALL");
  await expect(page.getByTestId("incident-row").filter({ hasText: summary })).toContainText("Closed");
});

test("choosing an allergen incident asks which allergen before it can be recorded", async ({ page }) => {
  await page.goto("/incidents");
  await page.getByRole("button", { name: "Report an incident" }).click();
  await page.locator("#r-kind").selectOption("ALLERGEN");
  await page.getByLabel("What happened, in a line").fill("Guest reacted to the dressing");
  await expect(page.getByText("An allergen incident has to say which allergen.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Record it" })).toBeDisabled();
  await page.getByLabel("Sesame").check();
  await expect(page.getByRole("button", { name: "Record it" })).toBeEnabled();
});
