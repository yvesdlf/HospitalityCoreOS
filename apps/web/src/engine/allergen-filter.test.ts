import { describe, expect, it } from "vitest";
import { applyAllergenFilter, judgeDish } from "./allergen-filter";

const soup = { id: "soup", allergens: ["CELERY"], mayContain: [] };
const bread = { id: "bread", allergens: ["GLUTEN_CEREALS"], mayContain: ["SESAME"] };
const salad = { id: "salad", allergens: [], mayContain: [] };
const satay = { id: "satay", allergens: ["peanuts"], mayContain: ["SESAME"] };

describe("allergen filter", () => {
  it("hides a dish that contains an avoided allergen, whatever spelling it is stored in", () => {
    expect(judgeDish(satay, ["PEANUTS"])).toBe("contains");
    const shown = applyAllergenFilter([soup, bread, salad, satay], { avoid: ["PEANUTS"], showMayContain: true });
    expect(shown.map((s) => s.dish.id)).toEqual(["soup", "bread", "salad"]);
  });

  it("hides a 'may contain' dish by default: a trace warning is for exactly this guest", () => {
    const shown = applyAllergenFilter([soup, bread, salad], { avoid: ["SESAME"], showMayContain: false });
    expect(shown.map((s) => s.dish.id)).toEqual(["soup", "salad"]);
  });

  it("shows it, marked, when asked to", () => {
    const shown = applyAllergenFilter([soup, bread, salad], { avoid: ["SESAME"], showMayContain: true });
    expect(shown.find((s) => s.dish.id === "bread")?.verdict).toBe("may_contain");
  });

  it("a dish that contains one avoided allergen and may contain another is 'contains'", () => {
    expect(judgeDish(satay, ["SESAME", "PEANUTS"])).toBe("contains");
  });

  it("no filter shows everything, unjudged", () => {
    const shown = applyAllergenFilter([soup, bread], { avoid: [], showMayContain: false });
    expect(shown.map((s) => s.verdict)).toEqual(["does_not_declare", "does_not_declare"]);
  });

  it("an unrecognised stored value still matches itself, so it can be avoided", () => {
    const pine = { id: "pine", allergens: ["Pine nuts"], mayContain: [] };
    expect(judgeDish(pine, ["pine nuts"])).toBe("contains");
  });
});
