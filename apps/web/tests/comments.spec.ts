// INC-002. A comment is added to a record, and a mention of somebody who is
// not at the venue is refused on screen. Who reads which thread, and who is
// told, are proved in test 176.
import { expect, test } from "@playwright/test";

test("a purchase order can be discussed, and a mention must be somebody here", async ({ page }) => {
  await page.goto("/purchasing");
  await page.getByRole("tab", { name: /Purchase orders/ }).click();
  await page.getByRole("button", { name: /^Comments/ }).first().click();
  const dialog = page.getByRole("dialog");
  const thread = dialog.getByTestId("comments");

  await thread.getByLabel("Add a comment").fill("@nobody-by-this-name can you chase this?");
  await thread.getByRole("button", { name: "Comment" }).click();
  await expect(page.getByText("Nobody here is called @nobody-by-this-name.")).toBeVisible();
  await expect(thread.getByTestId("comment").filter({ hasText: "nobody-by-this-name" })).toHaveCount(0);

  const said = `E2E supplier says Thursday ${Date.now()}`;
  await thread.getByLabel("Add a comment").fill(said);
  await thread.getByRole("button", { name: "Comment" }).click();
  await expect(thread.getByTestId("comment").filter({ hasText: said })).toBeVisible();
});
