import { expect, test } from "@playwright/test";

// PRO-001: the plan fills from the day's forecast covers, split by the menu
// mix. Forecast and sales come from fixtures: 50 covers forecast; 40 dishes
// sold to 20 guests on a day with a recorded count (two dishes a guest), 30 of
// one dessert and 10 of another. So 100 dishes: 75 and 25.
const A = "d863abd3-42f6-5a96-9ffe-78ba2cc7a9de"; // Desserts 02
const B = "8f1d2493-4570-5011-a417-d97d08b9035c"; // Desserts 03

test("the prep plan fills from the forecast and the menu mix", async ({ page }) => {
  await page.route(/\/rest\/v1\/sales_forecasts/, (route) => {
    const url = route.request().url();
    if (url.includes("actual_covers")) {
      return route.fulfill({ json: [{ forecast_for: "2026-11-01", actual_covers: 20 }] });
    }
    const day = decodeURIComponent(url).match(/forecast_for=gte\.(\d{4}-\d{2}-\d{2})/)![1];
    return route.fulfill({ json: [{ id: "f1", business_unit_id: null, business_units: null, forecast_for: day, covers: 50,
      net_sales: null, weeks_sampled: 8, samples_used: 8, note: null, actual_covers: null, actual_net_sales: null }] });
  });
  await page.route(/\/rest\/v1\/sales_lines/, (route) => route.fulfill({ json: [
    { recipe_id: A, units_sold: 30, business_date: "2026-11-01" },
    { recipe_id: B, units_sold: 10, business_date: "2026-11-01" },
  ] }));

  await page.goto("/production");
  await page.getByTestId("forecast-fill").getByRole("button", { name: "Fill" }).click();
  await expect(page.getByTestId("forecast-fill-said")).toContainText("50 covers forecast, split across 2 dishes");
  await expect(page.getByTestId("forecast-fill-said")).toContainText("2.0 dishes a guest");
  await expect(page.getByLabel("Covers for Desserts 02")).toHaveValue("75");
  await expect(page.getByLabel("Covers for Desserts 03")).toHaveValue("25");
});
