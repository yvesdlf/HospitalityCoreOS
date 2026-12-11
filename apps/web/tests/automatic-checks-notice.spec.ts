// ---------------------------------------------------------------------------
// VER-007: HR fills in the automatic checks notice, and cannot send it while
// it still promises staff "[who to ask]"
// ---------------------------------------------------------------------------
// Sending and acknowledging are the staff documents flow (0041) and are not
// re-tested here; nothing is sent, so the demo is left as it was.
// ---------------------------------------------------------------------------
import { test, expect } from "@playwright/test";

test("the notice is filled in as a policy to acknowledge, and held back without a contact", async ({ page }) => {
  await page.goto("/human-resources");
  await page.getByRole("tab", { name: "Send to staff" }).click({ timeout: 15_000 });
  await page.getByRole("button", { name: "Use the automatic checks notice" }).click();

  await expect(page.getByLabel("Title")).toHaveValue("Automatic checks on the records you enter");
  await expect(page.getByLabel("Message")).toHaveValue(/no scores, rankings or league tables/);
  await expect(page.getByRole("combobox", { name: "Document kind" })).toContainText("Policy");

  // Pick one recipient so the send button is live, then try to send.
  await page.getByRole("checkbox", { name: /^Staff 01/ }).check();
  await expect(page.getByRole("checkbox", { name: /must confirm they have read/ })).toBeChecked();
  await page.getByRole("button", { name: /^Send to 1 person$/ }).click();
  await expect(page.getByText("Say who staff should ask")).toBeVisible();
});
