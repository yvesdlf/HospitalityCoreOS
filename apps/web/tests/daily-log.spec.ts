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

test("the day's covers and sales are pulled from the takings, a correction keeps both numbers, weather is typed", async ({ page }) => {
  test.skip(!(URL && ANON) && !process.env.CI, "needs a local stack");
  const db = createClient(URL!, ANON!, { auth: { persistSession: false } });
  expect((await db.auth.signInWithPassword({ email: EMAIL, password: PASSWORD })).error).toBeNull();
  const { data: takings } = await db.from("daily_takings").select("on_date, covers").order("on_date", { ascending: false }).limit(50);
  const day = takings![0].on_date as string;
  const covers = takings!.filter((t) => t.on_date === day).reduce((s, t) => s + (t.covers ?? 0), 0);
  await db.from("daily_logs").delete().eq("on_date", day);

  try {
    await page.goto(`/daily-log?date=${day}`);
    await page.getByRole("button", { name: "Start the log" }).click();
    await expect(page.getByTestId("figure-covers")).toContainText("Not pulled yet");
    await page.getByRole("button", { name: "Pull from takings" }).click();
    await expect(page.getByTestId("figure-covers")).toContainText(`Covers: ${covers}`);
    await expect(page.getByTestId("figure-covers")).toContainText(`from the takings`);
    await expect(page.getByTestId("figure-sales")).toContainText("gross");

    await page.getByRole("button", { name: "Correct covers" }).click();
    await page.getByLabel("Covers you stand behind").fill(String(covers + 15));
    await expect(page.getByRole("button", { name: "Save correction" })).toBeDisabled();
    await page.getByLabel("Why it differs").fill("A party of 15 paid through the bar");
    await page.getByRole("button", { name: "Save correction" }).click();
    await expect(page.getByTestId("figure-covers"))
      .toContainText(`${covers + 15} (the takings said ${covers}: A party of 15 paid through the bar)`);

    await page.getByLabel("Conditions").fill("Heavy rain");
    await page.getByLabel("High °C").fill("24");
    await page.getByRole("button", { name: "Record weather" }).click();
    await expect(page.getByTestId("figure-weather")).toContainText("Heavy rain, high 24 °C");
    await expect(page.getByTestId("figure-weather")).toContainText("typed in");
  } finally {
    await db.from("daily_logs").delete().eq("on_date", day);
  }
});

test("an event added and changed on the log is the forecast's event, not a copy", async ({ page }) => {
  test.skip(!(URL && ANON) && !process.env.CI, "needs a local stack");
  const db = createClient(URL!, ANON!, { auth: { persistSession: false } });
  expect((await db.auth.signInWithPassword({ email: EMAIL, password: PASSWORD })).error).toBeNull();
  const day = new Date(Date.UTC(1990, 0, 1) + (Date.now() % 3000) * 86_400_000).toISOString().slice(0, 10);
  const later = new Date(Date.parse(`${day}T12:00:00Z`) + 2 * 86_400_000).toISOString().slice(0, 10);
  const name = `T-wedding-${Date.now()}`;
  await db.from("daily_logs").delete().eq("on_date", day);

  try {
    await page.goto(`/daily-log?date=${day}`);
    await page.getByRole("button", { name: "Start the log" }).click();
    await page.getByLabel("Event date").last().fill(later);
    await page.getByLabel("Event", { exact: true }).last().fill(name);
    await page.getByLabel("Effect on the forecast").last().selectOption("extra");
    await page.getByLabel("Covers", { exact: true }).last().fill("20");
    await page.getByRole("button", { name: "Add event" }).click();
    const item = page.getByRole("list", { name: "Events" }).getByRole("listitem").filter({ hasText: name });
    await expect(item).toContainText("+20 covers on the forecast");

    await item.getByRole("button", { name: `Edit ${name}` }).click();
    // In edit, the name is an input's value, which a text filter cannot see.
    const form = page.getByRole("list", { name: "Events" }).getByRole("listitem").filter({ has: page.getByRole("button", { name: "Save" }) });
    await form.getByLabel("Effect on the forecast").selectOption("override");
    await form.getByLabel("Covers", { exact: true }).fill("150");
    await form.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("list", { name: "Events" })).toContainText("forecast set to 150 covers");

    // The forecast's own table holds the change: one row, override set, extra cleared.
    await expect.poll(async () => {
      const { data } = await db.from("known_events").select("on_date, covers_override, covers_extra").eq("name", name);
      return data;
    }).toEqual([{ on_date: later, covers_override: 150, covers_extra: null }]);

    await page.getByRole("button", { name: `Remove ${name}` }).click();
    await expect.poll(async () => (await db.from("known_events").select("id").eq("name", name)).data?.length).toBe(0);
  } finally {
    await db.from("known_events").delete().eq("name", name);
    await db.from("daily_logs").delete().eq("on_date", day);
  }
});

test("submitting locks the log on screen and in the database, and what follows is an addendum", async ({ page }) => {
  test.skip(!(URL && ANON) && !process.env.CI, "needs a local stack");
  const db = createClient(URL!, ANON!, { auth: { persistSession: false } });
  expect((await db.auth.signInWithPassword({ email: EMAIL, password: PASSWORD })).error).toBeNull();
  // A submitted log is kept for good (0199), so each run takes a day in the
  // 1980s that no earlier run has used, rather than one it would have to delete.
  const { data: used } = await db.from("daily_logs").select("on_date").lt("on_date", "1990-01-01");
  const taken = new Set((used ?? []).map((r) => r.on_date as string));
  let n = Date.now() % 3000;
  let day = "";
  do { day = new Date(Date.UTC(1980, 0, 1) + n++ * 86_400_000).toISOString().slice(0, 10); } while (taken.has(day));

  {
    await page.goto(`/daily-log?date=${day}`);
    await page.getByRole("button", { name: "Start the log" }).click();
    await page.getByLabel("New note").fill("Fryer two slow to recover");
    await page.getByRole("button", { name: "Add note" }).click();
    await expect(page.getByLabel("Note", { exact: true })).toHaveValue("Fryer two slow to recover");

    await page.getByRole("button", { name: "Submit the log" }).click();
    await page.getByRole("button", { name: "Keep editing" }).click();
    await expect(page.getByText("Draft", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Submit the log" }).click();
    await page.getByRole("button", { name: "Submit and lock" }).click();

    await expect(page.getByText("Submitted", { exact: true })).toBeVisible();
    await expect(page.getByText(new RegExp(`Submitted by ${EMAIL.replace(".", "\\.")}`))).toBeVisible();
    await expect(page.getByLabel("Summary")).toBeDisabled();
    await expect(page.getByRole("button", { name: "Add note" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Pull from takings" })).toHaveCount(0);
    await expect(page.getByText("Fryer two slow to recover")).toBeVisible();

    // Not only the screen: the database refuses an edit from anywhere.
    const log = (await db.from("daily_logs").select("id").eq("on_date", day).single()).data!;
    const { error } = await db.from("daily_log_notes").update({ body: "quietly better" }).eq("log_id", log.id);
    expect(error?.message).toMatch(/locked/);

    await page.getByLabel("Addendum").fill("The fryer was the thermostat; engineer booked for Thursday.");
    await page.getByRole("button", { name: "Add to the log" }).click();
    const addenda = page.getByRole("list", { name: "Addenda" });
    await expect(addenda).toContainText("The fryer was the thermostat");
    await expect(addenda).toContainText(EMAIL);

    // Reopening (0258) is the executive chef's. The demo venue names
    // somebody else as the kitchen's approver, so the database refuses
    // the demo user, and the screen says why. Test 180 proves the rest.
    await page.getByRole("button", { name: "Reopen" }).click();
    await page.getByLabel("Why it is being reopened").fill("Wrong fryer");
    await page.getByRole("button", { name: "Reopen the log" }).click();
    await expect(page.getByText("The log was not reopened")).toBeVisible();
    await expect(page.getByText(/executive chef/).first()).toBeVisible();
  }
});

test("a submitted log is shared as a notice with its digest, and prints as a sheet", async ({ page }) => {
  test.skip(!(URL && ANON) && !process.env.CI, "needs a local stack");
  const db = createClient(URL!, ANON!, { auth: { persistSession: false } });
  expect((await db.auth.signInWithPassword({ email: EMAIL, password: PASSWORD })).error).toBeNull();
  // Submitted logs are kept for good (0199): take a 1970s day no earlier run has used.
  const { data: used } = await db.from("daily_logs").select("on_date").lt("on_date", "1980-01-01");
  const taken = new Set((used ?? []).map((r) => r.on_date as string));
  let n = Date.now() % 3000;
  let day = "";
  do { day = new Date(Date.UTC(1971, 0, 1) + n++ * 86_400_000).toISOString().slice(0, 10); } while (taken.has(day));

  await page.goto(`/daily-log?date=${day}`);
  await page.getByRole("button", { name: "Start the log" }).click();
  await page.getByLabel("New note").fill("Dish machine rinse arm blocked");
  await page.getByRole("button", { name: "Add note" }).click();
  await expect(page.getByLabel("Note", { exact: true })).toHaveValue("Dish machine rinse arm blocked");
  await expect(page.getByRole("button", { name: "Share" })).toHaveCount(0);
  await page.getByRole("button", { name: "Submit the log" }).click();
  await page.getByRole("button", { name: "Submit and lock" }).click();

  await page.getByRole("button", { name: "Share" }).click();
  await expect(page.getByRole("dialog")).toContainText("Sales figures and notes for a single outlet stay on the log");
  await page.getByLabel("Note to go with it").fill("Please book the engineer.");
  await page.getByRole("dialog").getByRole("button", { name: "Share" }).click();
  await expect(page.getByText("Log shared")).toBeVisible();

  const log = (await db.from("daily_logs").select("id").eq("on_date", day).single()).data!;
  const { data: notices } = await db.from("notifications").select("subject, body").eq("kind", "DAILY_LOG_SHARED").eq("entity_id", log.id);
  expect(notices).toHaveLength(1);
  expect(notices![0].body).toContain("Please book the engineer.");
  expect(notices![0].body).toContain("- Dish machine rinse arm blocked");

  await page.getByRole("link", { name: "Print or PDF" }).click();
  const sheet = page.getByRole("article", { name: "Daily log sheet" });
  await expect(sheet).toContainText(`Submitted by ${EMAIL}`);
  await expect(sheet).toContainText("Dish machine rinse arm blocked");
  await expect(page.getByRole("button", { name: "Print or save as PDF" })).toBeEnabled();
});
