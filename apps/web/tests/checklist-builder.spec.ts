import { expect, test } from "@playwright/test";

// NOT-005: a checklist is built with temperature, photo and signature
// questions, and filled in with real pictures: the photo and the drawn
// signature are uploaded to the run and the answers name them. Every write is
// caught; the database's own refusal of a typed "done" is proved in test 152.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const FORM = "0d0d0d0d-0000-4000-8000-000000000001";
const RUN = "0d0d0d0d-0000-4000-8000-000000000002";
const items = [
  { key: "fridge", label: "Walk-in temperature", type: "temperature", max: 5, required: true },
  { key: "door", label: "Photograph the locked door", type: "photo", required: true },
  { key: "sign", label: "Sign off", type: "signature", required: true },
];

test("a checklist is built, and filled in with a photograph and a signature", async ({ page }) => {
  const posted: Record<string, any[]> = {};
  const keep = (k: string, b: any) => { (posted[k] ??= []).push(b); };
  let attachmentN = 0;
  const answers: any[] = [];

  await page.route(/\/rest\/v1\/checklist_forms/, (r) => {
    if (r.request().method() === "POST") { keep("forms", r.request().postDataJSON()); return r.fulfill({ status: 201, body: "" }); }
    return r.fulfill({ json: [{ id: FORM, title: "T Closing", category: null, items, version: 1, active: true }] });
  });
  await page.route(/\/rest\/v1\/checklist_runs/, (r) => {
    if (r.request().method() === "POST") return r.fulfill({ status: 201, json: { id: RUN } });
    const url = r.request().url();
    if (url.includes(`id=eq.${RUN}`)) {
      return r.fulfill({ json: { id: RUN, form_id: FORM, form_version: 1, status: "OPEN", items_at_the_time: items,
        started_at: "2026-12-14T21:00:00Z", score_percent: null, passed: null, checklist_forms: { title: "T Closing" },
        checklist_answers: answers.map((a) => ({ item_key: a.item_key, value: a.value, passed: true })) } });
    }
    return r.fulfill({ json: [] });
  });
  await page.route(/\/rest\/v1\/checklist_answers/, (r) => {
    const b = r.request().postDataJSON();
    keep("answers", b);
    answers.push(b);
    return r.fulfill({ status: 201, body: "" });
  });
  await page.route(/\/storage\/v1\/object\/media\//, (r) => { keep("uploads", r.request().url()); return r.fulfill({ json: { Key: "k" } }); });
  await page.route(/\/rest\/v1\/attachments/, (r) => {
    if (r.request().method() !== "POST") return r.fallback();
    const b = r.request().postDataJSON();
    const id = `0d0d0d0d-0000-4000-8000-0000000000a${++attachmentN}`;
    keep("attachments", b);
    return r.fulfill({ status: 201, json: { ...b, id, org_id: "o", uploaded_at: "2026-12-14T21:00:00Z" } });
  });
  await page.route(/\/rest\/v1\/rpc\/complete_checklist_run/, (r) => { keep("complete", r.request().postDataJSON()); return r.fulfill({ json: true }); });

  await page.goto("/checklists");

  // ── Build ──
  await page.getByRole("button", { name: "New checklist" }).click();
  const builder = page.getByTestId("checklist-builder");
  await builder.getByLabel("Name").fill("T Opening");
  await builder.getByRole("button", { name: "Add question" }).click();
  await builder.getByLabel("Question 1", { exact: true }).fill("Dish-wash rinse temperature");
  await builder.getByLabel("Answered with").selectOption({ label: "Temperature (°C)" });
  await builder.getByLabel("Lowest allowed").fill("82");
  await builder.getByRole("button", { name: "Add question" }).click();
  await builder.getByLabel("Question 2", { exact: true }).fill("Which area");
  await builder.getByLabel("Answered with").nth(1).selectOption({ label: "Choice" });
  await builder.getByLabel("Options, separated by commas").fill("Kitchen");
  await expect(builder.getByTestId("builder-problems")).toContainText("fewer than two options");
  await expect(builder.getByRole("button", { name: "Save checklist" })).toBeDisabled();
  await builder.getByLabel("Options, separated by commas").fill("Kitchen, Bar");
  await builder.getByRole("button", { name: "Add question" }).click();
  await builder.getByLabel("Question 3", { exact: true }).fill("Signed by the closing manager");
  await builder.getByLabel("Answered with").nth(2).selectOption({ label: "Signature" });
  await builder.getByRole("button", { name: "Save checklist" }).click();
  await expect.poll(() => posted.forms?.[0]).toBeTruthy();
  expect(posted.forms[0].title).toBe("T Opening");
  expect(posted.forms[0].items.map((i: any) => [i.type, i.min ?? null])).toEqual([
    ["temperature", 82], ["choice", null], ["signature", null],
  ]);
  expect(posted.forms[0].items[1].options).toEqual(["Kitchen", "Bar"]);

  // ── Fill in ──
  await page.getByRole("tab", { name: "Fill in" }).click();
  await page.getByRole("button", { name: "Start" }).click();
  const run = page.getByTestId("checklist-run");
  await run.getByLabel("Walk-in temperature").fill("3.5");
  await run.getByRole("button", { name: "Save" }).click();
  await run.getByLabel("Photograph the locked door").setInputFiles({ name: "door.png", mimeType: "image/png", buffer: PNG });
  await expect(run.getByText("Photograph kept with this run.")).toBeVisible();

  const pad = run.getByTestId("signature-pad");
  const box = (await pad.boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 120, box.y + 30, { steps: 5 });
  await page.mouse.move(box.x + 220, box.y + box.height - 20, { steps: 5 });
  await page.mouse.up();
  await run.getByRole("button", { name: "Use this signature" }).click();
  await expect(run.getByText("Signed.")).toBeVisible();

  await run.getByRole("button", { name: "Complete" }).click();
  await expect.poll(() => posted.complete?.[0]).toEqual({ p_run: RUN });

  expect(posted.answers.map((a: any) => [a.item_key, a.value])).toEqual([
    ["fridge", "3.5"],
    ["door", "0d0d0d0d-0000-4000-8000-0000000000a1"],
    ["sign", "0d0d0d0d-0000-4000-8000-0000000000a2"],
  ]);
  expect(posted.attachments.map((a: any) => [a.parent_type, a.parent_id, a.mime_type])).toEqual([
    ["CHECKLIST_RUN", RUN, "image/png"], ["CHECKLIST_RUN", RUN, "image/png"],
  ]);
  expect(posted.uploads.every((u: string) => u.includes(`/CHECKLIST_RUN/${RUN}/`))).toBe(true);
});
