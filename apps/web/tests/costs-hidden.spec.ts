// ---------------------------------------------------------------------------
// IAM-003: somebody without Costs is told a cost is hidden, not shown a zero
// ---------------------------------------------------------------------------
// Signed in as viewer@culinarycore.local, who joins by role and so holds no
// Costs (0165). The database already sends them no cost row (104 proves it);
// what this checks is the screen. Before this, the mappers read the missing
// row as zero and every dish they opened said it cost Rp 0 at 0 % — a false
// statement, not a hidden one.
//
// The owner's half is the control: the same screens still print figures for
// somebody who may read them, so the test cannot pass by hiding everything.
// ---------------------------------------------------------------------------

import { test, expect, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { ready } from "./helpers";

const URL = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL;
const ANON = process.env.VITE_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;
const VIEWER = { email: "viewer@culinarycore.local", password: "demo-password-123" };
const configured = Boolean(URL && ANON);
const HIDDEN = /granted by the person you report to/;

async function firstRecipe(): Promise<string> {
  const db = createClient(URL!, ANON!, { auth: { persistSession: false } });
  expect((await db.auth.signInWithPassword(VIEWER)).error).toBeNull();
  const { data } = await db.from("recipes").select("id").order("name").limit(1);
  const id = data?.[0]?.id as string;
  expect(id, "the viewer reads no dish, so there is nothing to check").toBeTruthy();
  // The precondition the screen depends on: no cost row reaches this reader.
  const { data: costs } = await db.from("recipe_costs").select("recipe_id").limit(1);
  expect(costs ?? []).toEqual([]);
  return id;
}

async function signIn(page: Page) {
  await page.goto("/");
  await page.getByLabel("Email").fill(VIEWER.email);
  await page.getByLabel("Password").fill(VIEWER.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible({ timeout: 15_000 });
}

test.describe("costs without the Costs section", () => {
  test.skip(!configured && !process.env.CI,
    "needs a local stack: VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are not set");

  test.describe("a viewer", () => {
    test.use({ storageState: { cookies: [], origins: [] } });

    test("can print only the kitchen copy, which has no cost column to fill with dashes", async ({ page }) => {
      const recipe = await firstRecipe();
      await signIn(page);
      await page.goto(`/recipes/${recipe}/print`);
      await expect(page.getByRole("radio", { name: "Manager copy, with costs" })).toBeDisabled({ timeout: 15_000 });
      await expect(page.getByTestId("sheet-copy")).toHaveText("Kitchen copy, without costs");
      await expect(page.locator("article").getByRole("columnheader", { name: "Cost" })).toHaveCount(0);
    });

    test("is told the cost is hidden, and shown no zero", async ({ page }) => {
      const recipe = await firstRecipe();
      await signIn(page);

      await page.goto("/recipes");
      await ready(page, "Recipes");
      await expect(page.getByLabel("Cost hidden").first()).toBeVisible();

      await page.goto(`/recipes/${recipe}`);
      await page.waitForLoadState("networkidle");
      await expect(page.getByRole("note").filter({ hasText: HIDDEN })).toBeVisible();
      await expect(page.getByText("Total ingredient cost")).toHaveCount(0);
    });
  });

  test("the owner still reads the figures on the same screen", async ({ page }) => {
    const recipe = await firstRecipe();
    await page.goto(`/recipes/${recipe}`);
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("note").filter({ hasText: HIDDEN })).toHaveCount(0);
    await expect(page.getByText("Total ingredient cost")).toBeVisible();
  });
});
