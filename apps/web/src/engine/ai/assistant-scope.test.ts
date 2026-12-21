import { describe, expect, it } from "vitest";
import { safeLinks, screensFor } from "./assistant-scope";

describe("the assistant stays within what this person may open (AI-005)", () => {
  const cook = screensFor({ RECIPES: "WRITE", HYGIENE: "READ", ADMIN: "NONE" });

  it("offers only readable screens, plus the ones every member has", () => {
    const paths = cook.map((s) => s.path);
    expect(paths).toContain("/recipes");
    expect(paths).toContain("/procedures");
    expect(paths).toContain("/");
    expect(paths).not.toContain("/human-resources");
    expect(paths).not.toContain("/administration");
    expect(screensFor({}, true).map((s) => s.path)).toContain("/administration");
  });

  it("keeps links to those screens and their records, and nothing else", () => {
    const s = safeLinks("See [Recipes](/recipes/abc?x=1), [Admin](/administration), [log in here](https://evil.example/login), [x](//evil.example) and [Dashboard](/).", cook);
    expect(s.filter((x) => x.to).map((x) => x.to)).toEqual(["/recipes/abc?x=1", "/"]);
    expect(s.map((x) => x.text).join("")).toBe("See Recipes, Admin, log in here, x and Dashboard.");
  });

  it("does not treat a path that merely starts the same as the same screen", () => {
    expect(safeLinks("[a](/recipesxyz)", cook)[0].to).toBeUndefined();
    expect(safeLinks("[a](/administrationx)", screensFor({ ADMIN: "READ" }))[0].to).toBeUndefined();
  });

  it("links a bare path to an allowed screen, by its name", () => {
    const s = safeLinks("Go to Inventory at [/inventory]. Not /administration, nor /recipes/x/y.", screensFor({ INVENTORY: "READ", RECIPES: "READ" }));
    expect(s.filter((x) => x.to)).toEqual([{ text: "Inventory", to: "/inventory" }]);
    expect(s.map((x) => x.text).join("")).toBe("Go to Inventory at Inventory. Not /administration, nor /recipes/x/y.");
  });
});
