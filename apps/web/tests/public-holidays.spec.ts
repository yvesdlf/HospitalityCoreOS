// PPL-005: public holidays are imported with a preview, and a closed one is
// not counted in a leave request. The list is a fixture and writes are
// caught; who may keep the list is proved in test 188.
import { expect, test } from "@playwright/test";

test("a holiday list is previewed, imported, and a closed day is left out of leave", async ({ page }) => {
  const year = new Date().getUTCFullYear() + 1;
  let inserted: unknown[] | null = null;
  await page.route(/\/rest\/v1\/public_holidays/, async (route) => {
    if (route.request().method() === "POST") { inserted = route.request().postDataJSON(); return route.fulfill({ status: 201, body: "" }); }
    return route.fulfill({ json: [
      { id: "h-1", name: "Known Day", holiday_on: `${year}-01-01`, closed: false, note: null },
      ...(inserted ? [{ id: "h-2", name: "Nyepi", holiday_on: `${year}-03-08`, closed: true, note: null }] : []),
    ] });
  });
  await page.goto("/people");
  await page.getByRole("tab", { name: /Leave/ }).click({ timeout: 15_000 });
  const card = page.getByTestId("public-holidays");
  await card.getByLabel("Import holidays").setInputFiles({
    name: "holidays.csv", mimeType: "text/csv",
    buffer: Buffer.from(`date,name,closed\n${year}-03-08,Nyepi,yes\n${year}-01-01,Known Day,no\n${year}-13-01,Bad,no\n`),
  });
  const preview = page.getByTestId("holiday-import-preview");
  await expect(preview).toContainText("1 to add, 1 already listed, 1 will not import.");
  await expect(preview).toContainText("Line 4:");
  await preview.getByRole("button", { name: "Add 1" }).click();
  await expect(page.getByText("1 holidays added")).toBeVisible();
  expect(inserted).toEqual([expect.objectContaining({ holiday_on: `${year}-03-08`, name: "Nyepi", closed: true })]);
  await expect(card).toContainText("Nyepi");

  await page.getByRole("button", { name: /Request leave/ }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.locator('input[type="date"]').first().fill(`${year}-03-07`);
  await dialog.locator('input[type="date"]').nth(1).fill(`${year}-03-09`);
  await expect(dialog.getByTestId("leave-holidays")).toContainText("Not counted, the venue is closed: Nyepi");
});
