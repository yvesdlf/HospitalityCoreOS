import { expect, test } from "@playwright/test";

// INC-003 and INC-004. An incident is reported, refused a close-out request
// without an owner and an action, then put forward for closing, after which
// the person who asked is not offered the approval. Who sees which kind, the
// photo rules and who may approve are proved in tests 46, 173 and 174.

test("an incident is reported, owned and put forward for somebody else to close", async ({ page }) => {
  const summary = `Cold soup at table 4 ${Date.now()}`;
  await page.goto("/incidents");
  await page.getByRole("button", { name: "Report an incident" }).click();
  await page.getByLabel("What happened, in a line").fill(summary);
  await page.getByLabel("Guest name").fill("A guest");
  await page.getByRole("button", { name: "Record it" }).click();

  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: summary })).toBeVisible();
  await expect(dialog.getByText("No photographs.")).toBeVisible();

  await dialog.getByRole("button", { name: "Ask to close" }).click();
  await expect(page.getByText("Name who owns the follow-up. Say what was done.")).toBeVisible();

  await dialog.getByLabel("Follow-up owner").selectOption({ index: 1 });
  await dialog.getByLabel("What was done").fill("Replaced the soup and checked the hot cupboard");
  await dialog.getByRole("button", { name: "Ask to close" }).click();
  // The person who asked cannot be the one who approves (0251, test 174).
  await expect(dialog.getByRole("status")).toContainText("you cannot decide this one");
  await expect(dialog.getByRole("button", { name: "Approve and close" })).toHaveCount(0);
  await expect(dialog.getByTestId("close-decisions")).toContainText("asked to close");

  await page.keyboard.press("Escape");
  await expect(page.getByTestId("incident-row").filter({ hasText: summary })).toContainText("Actioned");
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
