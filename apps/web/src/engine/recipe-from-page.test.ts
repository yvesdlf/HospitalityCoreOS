import { describe, expect, it } from "vitest";
import { pageText, readIngredient, readQuantity, recipeFromMarkup } from "./recipe-from-page";

describe("reading a recipe from a page", () => {
  it("reads quantities as written", () => {
    expect(readQuantity("1 1/2")).toBe(1.5);
    expect(readQuantity("½")).toBe(0.5);
    expect(readQuantity("1½")).toBe(1.5);
    expect(readQuantity("1,5")).toBe(1.5);
    expect(readQuantity("3/4")).toBe(0.75);
    expect(readQuantity("a few")).toBeNull();
  });

  it("splits an ingredient line and keeps what it cannot read", () => {
    expect(readIngredient("200 g plain flour")).toEqual({ ingredient: "plain flour", quantity: 200, unit: "g" });
    expect(readIngredient("1 1/2 cups of sugar")).toEqual({ ingredient: "sugar", quantity: 1.5, unit: "cup" });
    expect(readIngredient("2 eggs")).toEqual({ ingredient: "eggs", quantity: 2, unit: null });
    expect(readIngredient("Salt to taste")).toEqual({ ingredient: "Salt to taste", quantity: null, unit: null });
    expect(readIngredient("½ tsp. salt")).toEqual({ ingredient: "salt", quantity: 0.5, unit: "tsp" });
  });

  it("finds the recipe in JSON-LD, inside a graph, with sections of steps", () => {
    const html = `<html><head>
      <script type="application/ld+json">{"@type":"WebSite","name":"x"}</script>
      <script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Organization"},
        {"@type":["Recipe"],"name":"Nasi goreng &amp; egg","recipeCategory":"Mains","recipeYield":["4 servings","4"],
         "recipeIngredient":["400 g cooked rice","2 tbsp kecap manis","Salt to taste"],
         "recipeInstructions":[{"@type":"HowToSection","itemListElement":[{"@type":"HowToStep","text":"Heat the wok."},{"@type":"HowToStep","text":"Fry the rice."}]}]}]}</script>
      </head><body>ignored</body></html>`;
    const r = recipeFromMarkup(html)!;
    expect(r.name).toBe("Nasi goreng & egg");
    expect(r.category).toBe("Mains");
    expect([r.yieldQty, r.yieldUnit]).toEqual([4, "servings"]);
    expect(r.lines).toEqual([
      { ingredient: "cooked rice", quantity: 400, unit: "g" },
      { ingredient: "kecap manis", quantity: 2, unit: "tbsp" },
      { ingredient: "Salt to taste", quantity: null, unit: null },
    ]);
    expect(r.method).toEqual(["Heat the wok.", "Fry the rice."]);
    expect(r.notes.join(" ")).toMatch(/not by AI.*1 ingredient line had no quantity/);
  });

  it("returns null when there is no recipe markup, or it is broken", () => {
    expect(recipeFromMarkup("<html><body><h1>Soup</h1></body></html>")).toBeNull();
    expect(recipeFromMarkup('<script type="application/ld+json">{broken</script>')).toBeNull();
  });

  it("gives the AI the readable text without scripts", () => {
    const t = pageText("<html><script>evil()</script><style>a{}</style><h1>Soup</h1><p>Boil &amp; stir</p></html>");
    expect(t).toBe("Soup\nBoil & stir");
  });
});
