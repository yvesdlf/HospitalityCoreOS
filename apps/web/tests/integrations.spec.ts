// ---------------------------------------------------------------------------
// INT-001: a connection is run, a bad day is parked, and running it again
// brings nothing in twice
// ---------------------------------------------------------------------------
// Against the real database: the run log, the idempotency and the parking are
// 0224's functions, and a mock would only prove the screen. The days are in
// 2023, clear of the demo seed's takings, and the connection is named per run
// so the suite can be run again on the same database.
// ---------------------------------------------------------------------------
import { test, expect } from "@playwright/test";

const FILE = [
  "date,outlet,channel,gross,covers",
  "2023-03-01,BAR,TILL,410.00,12",
  "2023-03-02,NOPE,TILL,99.00,3",
].join("\n");

test("a till file is run through a connection, and a day it cannot bring in waits for a person", async ({ page }) => {
  const name = `T till ${Date.now()}`;
  await page.goto("/administration");
  await page.getByRole("tab", { name: /Connections/ }).click();

  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByRole("button", { name: "Add connection" }).click();
  const connection = page.getByTestId("connection").filter({ hasText: name });
  await expect(connection).toContainText("Not worked recently");

  const runWith = async () => {
    const chooser = page.waitForEvent("filechooser").catch(() => null);
    await connection.getByRole("button", { name: "Run with a file" }).click();
    await chooser;
    await page.setInputFiles('input[aria-label="Till export file"]', {
      name: "till.csv", mimeType: "text/csv", buffer: Buffer.from(FILE),
    });
  };

  await runWith();
  const latest = page.getByTestId("integration-run").filter({ hasText: name }).first();
  await expect(latest).toContainText("partial", { timeout: 15_000 });
  await expect(latest.getByTestId("run-counts")).toHaveText("1 applied · 0 already there · 1 not brought in");
  await expect(connection).toContainText("Up to date");
  await expect(connection).toContainText("1 not brought in");

  const letter = page.getByTestId("dead-letter").filter({ hasText: name });
  await expect(letter).toHaveCount(1);
  await expect(letter).toContainText('no outlet with code "NOPE"');

  // The same file again: the good day is already there, the bad one is parked
  // again and replaces its earlier letter rather than sitting beside it.
  await runWith();
  await expect(page.getByTestId("integration-run").filter({ hasText: name })).toHaveCount(2, { timeout: 15_000 });
  await expect(latest.getByTestId("run-counts")).toHaveText("0 applied · 1 already there · 1 not brought in");
  await expect(letter).toHaveCount(1);

  // Letting it go needs a reason.
  const letGo = letter.getByRole("button", { name: "Let go" });
  await expect(letGo).toBeDisabled();
  await letter.getByRole("textbox").fill("Outlet closed; nothing to bring in");
  await letGo.click();
  await expect(letter).toHaveCount(0);
  await expect(connection).not.toContainText("not brought in");
});

test("a Simphony password is set and never shown", async ({ page }) => {
  const name = `T simphony ${Date.now()}`;
  await page.goto("/administration");
  await page.getByRole("tab", { name: /Connections/ }).click();

  await page.getByLabel("Connects to").selectOption("SIMPHONY");
  await page.getByLabel("Name", { exact: true }).fill(name);
  const add = page.getByRole("button", { name: "Add connection" });
  await page.getByLabel("Authentication server (https)").fill("https://simphony-idm.example.test");
  await page.getByLabel("Application server (https)").fill("http://insecure.example.test");
  await page.getByLabel("Organisation short name").fill("demo");
  await page.getByLabel("Client ID").fill("client-123");
  await page.getByLabel("API account username").fill("hcos-api");
  await page.getByLabel("Location reference").fill("101");
  await expect(add).toBeDisabled();
  await page.getByLabel("Application server (https)").fill("https://simphony.example.test");
  await add.click();

  const connection = page.getByTestId("connection").filter({ hasText: name });
  await expect(connection.getByTestId("secret-state")).toHaveText("No password set.");
  await expect(connection.getByRole("button", { name: "Run now" })).toBeDisabled();
  const field = connection.getByLabel(`New password for ${name}`);
  await field.fill("correct horse battery staple");
  await connection.getByRole("button", { name: "Set password" }).click();
  await expect(connection.getByTestId("secret-state")).toHaveText("Password set.");
  await expect(field).toHaveValue("");
  await expect(page.locator("body")).not.toContainText("correct horse battery staple");

  // Run now goes to the scheduled function as this administrator. What that
  // function does against Oracle is proved by scripts/prove-simphony-pull.sh
  // and the unit tests' stand-in; here, that the screen asks and reports.
  let asked: unknown = null;
  await page.route(/\/functions\/v1\/simphony-pull/, async (route) => {
    asked = route.request().postDataJSON();
    await route.fulfill({ json: { results: [{ connectionId: "x", outcome: "SUCCEEDED", applied: 2, skipped: 1, parked: 0 }] } });
  });
  await connection.getByRole("button", { name: "Run now" }).click();
  await expect(page.getByText("2 days applied, 1 already there, 0 could not be")).toBeVisible();
  expect(asked).toMatchObject({ connectionId: expect.any(String) });
});
