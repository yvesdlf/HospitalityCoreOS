// Correcting a punch (0264): asked for from the Attendance tab, then decided.
// Requests are caught so the demo data is untouched; who may decide, and that
// names and times are the database's, is proved in test 185.
import { expect, test } from "@playwright/test";

test("a punch correction is asked for, then approved", async ({ page }) => {
  let first: { id: string; first_name: string; last_name: string } | null = null;
  let gotFirst: () => void = () => {};
  const firstKnown = new Promise<void>((r) => { gotFirst = r; });
  await page.route(/\/rest\/v1\/employees\?/, async (route) => {
    const response = await route.fetch();
    const rows = await response.json();
    if (Array.isArray(rows) && rows.length) { first = rows[0]; gotFirst(); }
    await route.fulfill({ response, json: rows });
  });
  const monday = new Date();
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  const day = monday.toISOString().slice(0, 10);
  await page.route(/\/rest\/v1\/time_entries\?/, async (route) => {
    await firstKnown;
    return route.fulfill({ json: [{ id: "te-1", employee_id: first!.id, clock_in_at: `${day}T09:00:00Z`, clock_out_at: `${day}T17:00:00Z`, break_minutes: 30, shift_id: null }] });
  });
  let posted: Record<string, unknown> | null = null;
  let patched: Record<string, unknown> | null = null;
  await page.route(/\/rest\/v1\/time_corrections/, async (route) => {
    const m = route.request().method();
    if (m === "POST") { posted = route.request().postDataJSON(); return route.fulfill({ status: 201, body: "" }); }
    if (m === "PATCH") { patched = route.request().postDataJSON(); return route.fulfill({ json: [{ id: "c-1" }] }); }
    await firstKnown;
    return route.fulfill({ json: posted ? [{
      id: "c-1", time_entry_id: "te-1", corrected_clock_in_at: null, corrected_clock_out_at: null, corrected_break_minutes: 60,
      reason: "Took an hour", status: patched ? "APPROVED" : "REQUESTED", requested_by_email: "demo@x",
      decided_by_email: patched ? "chef@x" : null, decided_at: patched ? new Date().toISOString() : null, decision_note: null,
      time_entries: { employee_id: first!.id, clock_in_at: `${day}T09:00:00Z` },
    }] : [] });
  });

  await page.goto("/people");
  await page.getByRole("tab", { name: /Attendance/ }).click();
  const card = page.getByTestId("time-corrections");
  await card.getByLabel("Punch to correct").selectOption("te-1");
  await card.getByLabel("Corrected break, minutes").fill("60");
  await card.getByLabel("Why it is being corrected").fill("Took an hour");
  await card.getByRole("button", { name: "Ask for it" }).click();
  await expect(page.getByText("Correction asked for")).toBeVisible();
  expect(posted).toMatchObject({ time_entry_id: "te-1", corrected_break_minutes: 60, corrected_clock_in_at: null, corrected_clock_out_at: null, reason: "Took an hour" });
  await card.getByTestId("time-correction").getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("Correction approved")).toBeVisible();
  expect(patched).toEqual({ status: "APPROVED", decision_note: null });
  await expect(card.getByTestId("time-correction")).toContainText("approved");
});
