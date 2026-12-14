import { expect, test } from "@playwright/test";

// MNU-001: a menu's sections are read in order, a dish moves into one, and an
// outlet's own price is saved against the dish. Menus come from fixtures; every
// write is caught on its way out and answered.
const MENU = "0c0c0c0c-0000-4000-8000-000000000001";
const ITEM_A = "0c0c0c0c-0000-4000-8000-0000000000a1";
const ITEM_B = "0c0c0c0c-0000-4000-8000-0000000000b1";
const STARTERS = "0c0c0c0c-0000-4000-8000-0000000000s1".replace("s", "5");
const MAINS = "0c0c0c0c-0000-4000-8000-0000000000m1".replace("m", "6");
const TERRACE = "0c0c0c0c-0000-4000-8000-0000000000t1".replace("t", "7");

function pricing(id: string, name: string, price: number) {
  return { menu_item_id: id, menu_id: MENU, menu_name: "T All day", recipe_id: null, item_name: name, category: null,
    pos_item_code: null, is_available: true, price, priced_by: "menu item", recipe_cost: 10, contribution: price - 10,
    food_cost_percent: 10 };
}

test("sections in order, a dish moved into one, and the terrace's own price", async ({ page }) => {
  const writes: { table: string; method: string; body: any; url: string }[] = [];
  const catchWrite = (table: string) => async (route: any) => {
    const m = route.request().method();
    if (m === "GET") return route.fallback();
    writes.push({ table, method: m, body: route.request().postDataJSON(), url: route.request().url() });
    return route.fulfill({ status: 201, body: "" });
  };
  await page.route(/\/rest\/v1\/menus\?/, (r) => r.request().method() === "GET"
    ? r.fulfill({ json: [{ id: MENU, code: "T", name: "T All day", business_unit_id: null, active_from: "2026-12-01", active_to: null, note: null }] })
    : catchWrite("menus")(r));
  await page.route(/\/rest\/v1\/menu_item_pricing/, (r) => r.fulfill({ json:
    r.request().url().includes("menu_id=eq.") ? [pricing(ITEM_A, "T Soup", 40), pricing(ITEM_B, "T Steak", 120)] : [] }));
  await page.route(/\/rest\/v1\/sales_codes_unmapped/, (r) => r.fulfill({ json: [] }));
  await page.route(/\/rest\/v1\/menu_sections/, async (r) => r.request().method() === "GET"
    ? r.fulfill({ json: [{ id: MAINS, name: "Mains", sort_order: 2 }, { id: STARTERS, name: "Starters", sort_order: 1 }] })
    : catchWrite("menu_sections")(r));
  await page.route(/\/rest\/v1\/menu_items\?/, async (r) => r.request().method() === "GET"
    ? r.fulfill({ json: [{ id: ITEM_A, section_id: null }, { id: ITEM_B, section_id: MAINS }] })
    : catchWrite("menu_items")(r));
  await page.route(/\/rest\/v1\/menu_item_place_pricing/, (r) => r.fulfill({ json: [] }));
  await page.route(/\/rest\/v1\/menu_item_overrides/, catchWrite("menu_item_overrides"));
  await page.route(/\/rest\/v1\/business_units/, (r) => r.fulfill({ json: [
    { id: TERRACE, code: "TER", name: "Terrace", parent_id: null, manager_employee_id: null, approval_threshold: null, active: true },
  ] }));

  await page.goto("/menus");
  const builder = page.getByTestId("menu-builder");
  const sections = builder.getByTestId("menu-section");
  await expect(sections.nth(0)).toContainText("Starters");
  await expect(sections.nth(1)).toContainText("Mains");
  await expect(sections.nth(1)).toContainText("T Steak");
  await expect(sections.nth(2)).toContainText("Not in a section");
  await expect(sections.nth(2)).toContainText("T Soup");

  await builder.getByLabel("Section for T Soup").selectOption({ label: "Starters" });
  await expect.poll(() => writes.find((w) => w.table === "menu_items")?.body).toEqual({ section_id: STARTERS });

  await builder.getByRole("button", { name: "Move Mains up" }).click();
  await expect.poll(() => writes.filter((w) => w.table === "menu_sections").length).toBe(2);
  const order = writes.filter((w) => w.table === "menu_sections")
    .map((w) => [w.url.match(/id=eq\.([0-9a-f-]+)/)![1], w.body.sort_order]);
  expect(order).toEqual([[MAINS, 1], [STARTERS, 2]]);

  await builder.getByLabel("Dish", { exact: true }).selectOption({ label: "T Steak" });
  await builder.getByLabel("Outlet", { exact: true }).selectOption({ label: "Terrace" });
  await builder.getByLabel("Price there").fill("150");
  await builder.getByRole("button", { name: "Save change" }).click();
  await expect.poll(() => writes.find((w) => w.table === "menu_item_overrides")?.body).toEqual({
    menu_item_id: ITEM_B, business_unit_id: TERRACE, price: 150, is_available: null,
  });

  await builder.getByLabel("Until (blank: no end)").fill("2026-11-01");
  await expect(builder.getByText("The end is before the start.")).toBeVisible();
  await expect(builder.getByRole("button", { name: "Save dates" })).toBeDisabled();
});
