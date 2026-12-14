import { expect, test } from "@playwright/test";

// RCP-005: the dish sheet scales by portions, by a budget, or backwards from
// a food cost target, and the scale is kept in the address.
const DISH = "d863abd3-42f6-5a96-9ffe-78ba2cc7a9de"; // Desserts 02, one portion

test("a dish scales to portions, and a target gives a portion or a price", async ({ page }) => {
  await page.goto(`/recipes/${DISH}/print`);
  const form = page.getByRole("form", { name: "Scale this dish" });
  await expect(form).toBeVisible({ timeout: 15_000 });

  await form.getByLabel("Portions").fill("12");
  await expect(page).toHaveURL(/portions=12/);
  await expect(page.getByTestId("scale-summary")).toContainText("12 × the recipe, 12 ");

  await form.getByLabel("Food cost %").fill("20");
  await expect(page).toHaveURL(/fc=20/);
  const summary = page.getByTestId("scale-summary");
  await expect(summary).toContainText("20% food cost");
  await expect(summary).toContainText("Or keep the portion and charge");

  // A reload keeps it: the scale is in the address, so a scaled sheet can be sent.
  await page.reload();
  await expect(page.getByTestId("scale-summary")).toContainText("20% food cost");
});
