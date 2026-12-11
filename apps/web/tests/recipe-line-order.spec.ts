// ---------------------------------------------------------------------------
// RCP-002: lines on a card can be put in a different order, by keyboard as
// well as by dragging, and are renumbered as they move
// ---------------------------------------------------------------------------
// Nothing is saved: the move is checked on screen and the page is left, so the
// demo card the visual baselines are taken from stays as it was. Saving keeps
// the array's order (replaceRecipeLines numbers rows by position).
// ---------------------------------------------------------------------------
import { test, expect } from "@playwright/test";

const rows = (page: import("@playwright/test").Page) => page.getByTestId("ingredient-line");

test("a line moves up by button and down by dragging, and the numbers follow", async ({ page }) => {
  await page.goto("/recipes");
  await page.getByRole("cell", { name: "Desserts 03", exact: true }).click({ timeout: 15_000 });
  await expect(rows(page)).toHaveCount(4);

  const second = (await rows(page).nth(1).locator("td").nth(1).innerText()).split("\n")[0];
  const first = (await rows(page).nth(0).locator("td").nth(1).innerText()).split("\n")[0];

  await page.getByRole("button", { name: `Move ${second} up` }).click();
  await expect(rows(page).nth(0)).toContainText(second);
  await expect(rows(page).nth(1)).toContainText(first);
  await expect(rows(page).nth(0).locator("td").first()).toHaveText("1");
  await expect(rows(page).nth(1).locator("td").first()).toHaveText("2");

  // The first line cannot go further up.
  await expect(page.getByRole("button", { name: `Move ${second} up` })).toBeDisabled();

  // Drag the top line onto the last row.
  await rows(page).nth(0).locator("[draggable=true]").dragTo(rows(page).nth(3));
  await expect(rows(page).nth(3)).toContainText(second);
  await expect(rows(page).nth(3).locator("td").first()).toHaveText("4");
});

test("labelling lines puts them under a heading with a subtotal", async ({ page }) => {
  await page.goto("/recipes");
  await page.getByRole("cell", { name: "Desserts 03", exact: true }).click({ timeout: 15_000 });
  await expect(rows(page)).toHaveCount(4);
  // An unlabelled card shows no headings at all.
  await expect(page.getByTestId("line-group-heading")).toHaveCount(0);

  const first = (await rows(page).nth(0).locator("td").nth(1).innerText()).split("\n")[0];
  const second = (await rows(page).nth(1).locator("td").nth(1).innerText()).split("\n")[0];
  await page.getByLabel(`Group for ${first}`).fill("Sauce");
  await page.getByLabel(`Group for ${second}`).fill("Sauce");

  await expect(page.getByTestId("line-group-heading")).toHaveText(["Sauce", "No group"]);
  await expect(page.getByTestId("line-group-subtotal")).toHaveCount(2);
  await expect(page.getByTestId("line-group-subtotal").first()).toContainText("Sauce subtotal");
});
