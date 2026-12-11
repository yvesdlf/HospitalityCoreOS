// ---------------------------------------------------------------------------
// IAM-003: the person who decides somebody's costing can do it from People
// ---------------------------------------------------------------------------
// 0165 lets a superior or an owner grant Costs; 0167 tells them whose. The
// viewer has a staff record linked to their account (seed.sql), which is what
// makes them somebody's to decide. The owner grants them reading from the
// People page and the database is asked what the viewer now reads. The grant
// is taken away again afterwards, so the rest of the suite sees the seed.
// ---------------------------------------------------------------------------

import { test, expect } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { ready } from "./helpers";

const URL = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL;
const ANON = process.env.VITE_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;
const OWNER = { email: "demo@culinarycore.local", password: "demo-password-123" };
const VIEWER = { email: "viewer@culinarycore.local", password: "demo-password-123" };
const configured = Boolean(URL && ANON);

async function client(who: typeof OWNER): Promise<SupabaseClient> {
  const db = createClient(URL!, ANON!, { auth: { persistSession: false } });
  expect((await db.auth.signInWithPassword(who)).error).toBeNull();
  return db;
}

test.describe("granting costs from People", () => {
  test.skip(!configured && !process.env.CI,
    "needs a local stack: VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are not set");

  test("the owner grants the viewer reading, and the database holds it", async ({ page }) => {
    const owner = await client(OWNER);
    const viewer = await client(VIEWER);
    const viewerId = (await viewer.auth.getUser()).data.user!.id;

    try {
      await page.goto("/human-resources");
      await ready(page, "Human Resources");
      const select = page.getByLabel("Costs access for Vera Viewer");
      await expect(select).toHaveValue("NONE");

      page.once("dialog", (d) => d.accept("E2E: Vera checks the menu costing"));
      await select.selectOption("READ");
      await expect(select).toHaveValue("READ");

      const { data } = await viewer.from("recipe_costs").select("recipe_id").limit(1);
      expect(data?.length, "after the grant the viewer reads what a dish costs").toBe(1);
    } finally {
      await owner.rpc("set_section_access", {
        p_user: viewerId, p_section: "COSTS", p_level: "NONE", p_unit: null,
        p_reason: "E2E: put back",
      });
    }
  });
});
