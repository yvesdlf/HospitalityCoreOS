import { expect, test } from "@playwright/test";

// MNU-005. A menu is cloned for next season, its dates are changed, and the
// change is undone from its history. Which dishes, modifiers and sections
// come back, and who may do it, is proved in test 170.

test("a menu is cloned, changed and restored", async ({ page }) => {
  const stamp = Date.now();
  const name = `Next season ${stamp}`;
  await page.goto("/menus");
  await page.getByRole("button", { name: "New menu" }).click();
  await page.locator("#menu-name").fill(`This season ${stamp}`);
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.getByRole("button", { name: new RegExp(`This season ${stamp}`) })).toHaveAttribute("aria-current", "true");
  await page.getByRole("button", { name: "Clone" }).click();
  await page.getByLabel("New menu name").fill(name);
  await page.getByLabel("Runs from").last().fill("2027-06-01");
  await page.getByRole("button", { name: "Clone menu" }).click();
  await expect(page.getByRole("button", { name: new RegExp(name) })).toHaveAttribute("aria-current", "true");

  const from = page.locator("#mb-from");
  await expect(from).toHaveValue("2027-06-01");
  await from.fill("2027-07-01");
  await page.getByRole("button", { name: /save dates/i }).click();

  const history = page.getByTestId("version-compare");
  await expect(history.getByRole("button", { name: "Restore v1" })).toBeVisible();
  page.once("dialog", (d) => void d.accept());
  await history.getByRole("button", { name: "Restore v1" }).click();
  await expect(page.getByText("Menu restored to v1")).toBeVisible();
  await expect(from).toHaveValue("2027-06-01");
});
