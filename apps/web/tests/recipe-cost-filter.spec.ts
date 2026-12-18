import { expect, test } from "@playwright/test";

// RCP-009: dishes filtered by what they cost, on the real demo menu.
test("a food cost ceiling keeps only the dishes under it", async ({ page }) => {
  await page.goto("/recipes");
  const rows = page.locator("tbody tr");
  await expect(rows.first()).toBeVisible({ timeout: 15_000 });
  // The list is paged, so the total comes from "Showing 1–25 of N".
  const total = async () => {
    const t = await page.getByText(/^Showing .* of /).innerText().catch(() => "of 0");
    return Number(t.split(" of ")[1].replace(/[^\d]/g, ""));
  };
  const all = await total();

  const headers = await page.getByRole("columnheader").allInnerTexts();
  const col = headers.findIndex((h) => /Food Cost/i.test(h));
  expect(col).toBeGreaterThanOrEqual(0);
  const percents = async () =>
    (await rows.locator(`td:nth-child(${col + 1})`).allInnerTexts())
      .map((t) => Number(t.replace(/[^\d,.]/g, "").replace(",", ".")));
  const shown = (await percents()).sort((a, b) => a - b);
  const ceiling = shown[Math.floor(shown.length / 2)];

  await page.getByLabel("Food cost at most, in percent").fill(String(ceiling));
  await expect.poll(total).toBeLessThan(all);
  for (const p of await percents()) expect(p).toBeLessThanOrEqual(ceiling);

  await page.getByLabel("Food cost at most, in percent").fill("");
  await expect.poll(total).toBe(all);
});
