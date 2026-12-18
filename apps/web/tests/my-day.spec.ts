import { expect, test } from "@playwright/test";

// NOT-004. My day lists the person's own work, late first, each line going
// to where it is done. Whose rows come back is proved in test 172; this
// feeds a known answer and checks the order and the links.

test("my day puts what is late first and links each line to its screen", async ({ page }) => {
  await page.route(/\/rest\/v1\/rpc\/my_day/, (route) => route.fulfill({ json: [
    { kind: "PREP", ref: "p1", title: "Dinner", detail: "3 ticked off so far", due_at: null, state: "OPEN" },
    { kind: "HACCP", ref: "h1", title: "Walk-in fridge", detail: null, due_at: "2099-01-01T14:00:00Z", state: "DUE" },
    { kind: "TASK", ref: "t1", title: "Read the allergen policy", detail: null, due_at: "2020-01-01T00:00:00Z", state: "OVERDUE" },
  ] }));
  await page.goto("/my-day");
  const items = page.getByTestId("my-day-item");
  await expect(items).toHaveCount(3);
  await expect(page.getByRole("status")).toHaveText("1 already late");
  await expect(items.nth(0)).toContainText("Read the allergen policy");
  await expect(items.nth(0)).toContainText("Overdue");
  await expect(items.nth(1)).toContainText("Walk-in fridge");
  await expect(items.nth(2).getByRole("link", { name: "Dinner" })).toHaveAttribute("href", "/production");
  await items.nth(1).getByRole("link", { name: "Walk-in fridge" }).click();
  await expect(page).toHaveURL(/\/hygiene$/);
});
