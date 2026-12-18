// ---------------------------------------------------------------------------
// INT-008: a weather feed is added, and the daily log takes its forecast,
// credited, and never over weather a person typed
// ---------------------------------------------------------------------------
// Against the real database. MET Norway itself is never called: the forecast
// is written through record_weather_day as the runner would, and the adapter
// that reads the provider is proved in its unit tests with a stand-in fetch.
// ---------------------------------------------------------------------------
import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const URL = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL;
const ANON = process.env.VITE_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;
const EMAIL = process.env.CCOS_EMAIL ?? "demo@culinarycore.local";
const PASSWORD = process.env.CCOS_PASSWORD ?? "demo-password-123";

test("a weather feed's forecast lands in the daily log, credited", async ({ page }) => {
  test.skip(!(URL && ANON) && !process.env.CI, "needs a local stack");
  const db = createClient(URL!, ANON!, { auth: { persistSession: false } });
  expect((await db.auth.signInWithPassword({ email: EMAIL, password: PASSWORD })).error).toBeNull();
  const name = `T weather ${Date.now()}`;
  const day = "2021-06-15";
  await db.from("daily_logs").delete().eq("on_date", day);

  try {
    await page.goto("/administration");
    await page.getByRole("tab", { name: /Connections/ }).click();
    await page.getByLabel("Connects to").selectOption("WEATHER_METNO");
    await expect(page.getByTestId("weather-terms")).toContainText("CC BY 4.0");
    await page.getByLabel("Name", { exact: true }).fill(name);
    await page.getByLabel(/Latitude/).fill("95");
    await page.getByLabel(/Longitude/).fill("55.2708");
    await expect(page.getByRole("button", { name: "Add connection" })).toBeDisabled();
    await page.getByLabel(/Latitude/).fill("25.204849");
    await page.getByRole("button", { name: "Add connection" }).click();
    const connection = page.getByTestId("connection").filter({ hasText: name });
    await expect(connection).toContainText("Weather forecast (MET Norway)");
    await expect(connection.getByRole("button", { name: "Run now" })).toBeVisible();

    const { data: c } = await db.from("integration_connections").select("id, settings").eq("name", name).single();
    expect(c!.settings.lat).toBe(25.2048);
    const { error } = await db.rpc("record_weather_day", {
      p_connection: c!.id, p_on_date: day, p_temp_min: 31, p_temp_max: 41, p_precipitation: 0,
      p_symbol: "clearsky_day", p_issued_at: "2021-06-15T06:00:00Z",
    });
    expect(error).toBeNull();

    await page.goto(`/daily-log?date=${day}`);
    await page.getByRole("button", { name: "Start the log" }).click();
    await page.getByRole("button", { name: "Use the forecast" }).click();
    await expect(page.getByTestId("figure-weather")).toContainText("clear sky, high 41 °C, low 31 °C");
    await expect(page.getByTestId("weather-credit")).toContainText("A forecast, not a measurement. Weather forecast from MET Norway");

    await page.getByLabel("Conditions").fill("Sandstorm");
    await page.getByRole("button", { name: "Record weather" }).click();
    await expect(page.getByTestId("figure-weather")).toContainText("typed in");
    await expect(page.getByRole("button", { name: "Use the forecast" })).toHaveCount(0);
  } finally {
    await db.from("daily_logs").delete().eq("on_date", day);
    await db.from("integration_connections").delete().eq("name", name);
  }
});
