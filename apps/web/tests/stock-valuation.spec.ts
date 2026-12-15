import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

// INV-007. The screen's total is the database's figures added up, and a
// date before anything arrived values nothing.

const URL = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL;
const ANON = process.env.VITE_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;
const EMAIL = process.env.CCOS_EMAIL ?? "demo@culinarycore.local";
const PASSWORD = process.env.CCOS_PASSWORD ?? "demo-password-123";

test("the stock is valued as of a chosen day, and the total is the lines added up", async ({ page }) => {
  test.skip(!(URL && ANON) && !process.env.CI, "needs a local stack");
  const db = createClient(URL!, ANON!, { auth: { persistSession: false } });
  expect((await db.auth.signInWithPassword({ email: EMAIL, password: PASSWORD })).error).toBeNull();
  const org = (await db.from("organization_members").select("organization_id").limit(1).single()).data!.organization_id;
  const today = new Date().toLocaleDateString("en-CA");
  const rows = (await db.rpc("stock_valuation_on", { p_org: org, p_date: today })).data as { value: string | null }[];
  const valued = rows.filter((r) => r.value !== null).length;
  expect(valued).toBeGreaterThan(0);

  await page.goto("/inventory");
  await page.getByRole("tab", { name: "Valuation" }).click();
  await expect(page.getByTestId("valuation-line")).toHaveCount(rows.length);
  await expect(page.getByTestId("valuation-total")).toContainText(`across ${valued} product`);

  await page.getByLabel("At the end of").fill("2000-01-01");
  await expect(page.getByText("Nothing was held at the end of that day.")).toBeVisible();
});
