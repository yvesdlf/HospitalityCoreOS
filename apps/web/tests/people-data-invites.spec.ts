// ---------------------------------------------------------------------------
// WSP-008: an owner allows candidates' details in invites, then withdraws it
// (0180). 118 proves who may and that the gate follows; this proves the
// screen does both and shows the history. It ends withdrawn, as it began.
// ---------------------------------------------------------------------------
import { test, expect } from "@playwright/test";

test("an owner allows candidates' details in invites, then withdraws it, and both are kept", async ({ page }) => {
  await page.goto("/settings");
  await page.getByRole("tab", { name: "Venue" }).click();
  const card = page.getByTestId("people-data-invites");
  await expect(card.getByTestId("standing-CANDIDATES")).toHaveText("Not allowed", { timeout: 15_000 });

  await card.getByLabel("Why (optional)").first().fill("Interviews in managers' calendars");
  await card.getByRole("button", { name: "Allow" }).first().click();
  await expect(card.getByTestId("standing-CANDIDATES")).toHaveText(/Allowed by .*: Interviews in managers' calendars/);
  await expect(card.getByTestId("standing-STAFF")).toHaveText("Not allowed");

  await card.getByRole("button", { name: "Withdraw" }).click();
  await expect(card.getByTestId("standing-CANDIDATES")).toHaveText("Not allowed");
  await card.getByText("Earlier sign-offs").click();
  await expect(card.getByText(/Candidates' details: allowed by .* withdrawn by/).first()).toBeVisible();
});
