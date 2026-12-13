// ---------------------------------------------------------------------------
// LOG-003: today's log, typed on a bad connection
// ---------------------------------------------------------------------------
// The lock, the signatures and the venue are proved in supabase/tests/133.
// Here: starting a day, a person in charge, a note, and a summary that is
// kept on the device when the save fails and goes up when the page is back.
// ---------------------------------------------------------------------------
import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const URL = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL;
const ANON = process.env.VITE_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;
const EMAIL = process.env.CCOS_EMAIL ?? "demo@culinarycore.local";
const PASSWORD = process.env.CCOS_PASSWORD ?? "demo-password-123";

test("a day is started, staffed and noted, and a summary that could not save is kept and sent later", async ({ page }) => {
  test.skip(!(URL && ANON) && !process.env.CI, "needs a local stack");
  const db = createClient(URL!, ANON!, { auth: { persistSession: false } });
  expect((await db.auth.signInWithPassword({ email: EMAIL, password: PASSWORD })).error).toBeNull();
  // A day of its own, in the past, so a rerun never meets the last run's log.
  const day = new Date(Date.UTC(2001, 0, 1) + (Date.now() % 7000) * 86_400_000).toISOString().slice(0, 10);
  await db.from("daily_logs").delete().eq("on_date", day);

  try {
    await page.goto(`/daily-log?date=${day}`);
    await expect(page.getByText("No log was kept for this day")).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "Start the log" }).click();
    await expect(page.getByText("Draft", { exact: true })).toBeVisible();
    await expect(page.getByText(`Started by ${EMAIL}`)).toBeVisible();

    await page.getByLabel("Service").fill("Dinner");
    await page.getByLabel("Name of the person in charge").fill("Ana (agency)");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByText("Dinner: Ana (agency)")).toBeVisible();

    await page.getByLabel("New note").fill("Walk-in alarm at 21:40, reset by the KP");
    await page.getByRole("button", { name: "Add note" }).click();
    await expect(page.getByRole("region", { name: "The venue" }).getByText(EMAIL)).toBeVisible();

    // The save fails: the words stay on the device and the page says so.
    await page.route(/\/rest\/v1\/daily_logs\?/, (r) => (r.request().method() === "PATCH" ? r.abort() : r.continue()));
    await page.getByLabel("Summary").fill("Busy, 97 covers, one complaint about a cold main.");
    await expect(page.getByTestId("summary-state")).toHaveText(/Kept on this device/, { timeout: 10_000 });
    const before = (await db.from("daily_logs").select("summary").eq("on_date", day).single()).data!;
    expect(before.summary).toBeNull();

    // Back with a connection: the device copy is put back and sent.
    await page.unroute(/\/rest\/v1\/daily_logs\?/);
    await page.reload();
    await expect(page.getByLabel("Summary")).toHaveValue("Busy, 97 covers, one complaint about a cold main.");
    await expect(page.getByTestId("summary-state")).toHaveText("Saved", { timeout: 10_000 });
    await expect.poll(async () => (await db.from("daily_logs").select("summary").eq("on_date", day).single()).data!.summary)
      .toBe("Busy, 97 covers, one complaint about a cold main.");
  } finally {
    await db.from("daily_logs").delete().eq("on_date", day);
  }
});
