import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

// PRO-003. Plans for two days running, one dish that uses a preparation
// with no shelf life of its own: the venue default (3 days, or the venue's
// PREP_USE_BY_DAYS) covers both days, so it is made once, on the first, and
// the schedule says the default was assumed.

const URL = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL;
const ANON = process.env.VITE_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;
const EMAIL = process.env.CCOS_EMAIL ?? "demo@culinarycore.local";
const PASSWORD = process.env.CCOS_PASSWORD ?? "demo-password-123";

test("a preparation is made once for the days its use-by covers", async ({ page }) => {
  test.skip(!(URL && ANON) && !process.env.CI, "needs a local stack");
  const db = createClient(URL!, ANON!, { auth: { persistSession: false } });
  expect((await db.auth.signInWithPassword({ email: EMAIL, password: PASSWORD })).error).toBeNull();
  const tz = (await db.from("organizations").select("timezone").limit(1).single()).data!.timezone ?? "UTC";
  const dish = (await db.from("recipe_lines").select("recipe_id, sub_recipes!inner(name, shelf_life_days)")
    .not("sub_recipe_id", "is", null).is("sub_recipes.shelf_life_days", null).limit(1).single()).data as any;
  const prep = dish.sub_recipes.name as string;

  const day0 = new Date().toLocaleDateString("en-CA", { timeZone: tz });
  const d = new Date(`${day0}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1);
  const day1 = d.toISOString().slice(0, 10);
  const plan = (id: string, date: string) => ({
    id, org_id: "x", planned_for: date, service: null, note: null, created_by_email: null, created_at: new Date().toISOString(),
    production_plan_lines: [{ recipe_id: dish.recipe_id, covers: 10 }],
  });
  await page.route(/\/rest\/v1\/production_plans\?/, (route) =>
    route.request().method() === "GET" ? route.fulfill({ json: [plan("p1", day1), plan("p0", day0)] }) : route.continue());

  await page.goto("/production");
  await page.getByRole("tab", { name: "Week ahead" }).click();
  const first = page.locator(`[data-testid="schedule-day"][data-date="${day0}"]`);
  const second = page.locator(`[data-testid="schedule-day"][data-date="${day1}"]`);
  await expect(page.getByTestId("schedule-day")).toHaveCount(7);
  await expect(first.getByTestId("scheduled-batch").filter({ hasText: prep })).toContainText(`for 2 days, to ${day1}`);
  await expect(second.getByTestId("scheduled-batch").filter({ hasText: prep })).toHaveCount(0);
  await expect(page.locator('[data-kind="DEFAULT_SHELF_LIFE"]').filter({ hasText: prep })).toBeVisible();
});
