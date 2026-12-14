import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const URL = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL;
const ANON = process.env.VITE_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;
const EMAIL = process.env.CCOS_EMAIL ?? "demo@culinarycore.local";
const PASSWORD = process.env.CCOS_PASSWORD ?? "demo-password-123";

// SRF-006: the preparations list sorts, and several change status at once.
test("sub recipes sort by cost and change status together", async ({ page }) => {
  test.skip(!(URL && ANON) && !process.env.CI, "needs a local stack");
  const db = createClient(URL!, ANON!, { auth: { persistSession: false } });
  expect((await db.auth.signInWithPassword({ email: EMAIL, password: PASSWORD })).error).toBeNull();
  const names = ["Batter 01", "Batter 02"];

  try {
    await page.goto("/sub-recipes");
    const costHead = page.getByRole("columnheader", { name: "Total Cost" });
    await costHead.getByRole("button").click();
    await expect(costHead).toHaveAttribute("aria-sort", "ascending");
    await costHead.getByRole("button").click();
    await expect(costHead).toHaveAttribute("aria-sort", "descending");

    await page.getByRole("columnheader", { name: "Name" }).getByRole("button").click();
    await page.getByPlaceholder(/search/i).fill("Batter 0");
    for (const n of names) await page.getByRole("checkbox", { name: `Select ${n}` }).click();
    const bar = page.getByRole("region", { name: "Change several at once" });
    await expect(bar).toContainText("2 selected");
    await bar.getByRole("combobox", { name: "New status" }).click();
    await page.getByRole("option", { name: "UPDATE" }).click();
    await bar.getByRole("button", { name: "Apply" }).click();
    await expect(page.getByText("2 set to UPDATE")).toBeVisible();
    await expect.poll(async () =>
      (await db.from("sub_recipes").select("status").in("name", names)).data?.map((r) => r.status).join(","),
    ).toBe("UPDATE,UPDATE");
  } finally {
    await db.from("sub_recipes").update({ status: "ACTUAL" }).in("name", names);
  }
});
