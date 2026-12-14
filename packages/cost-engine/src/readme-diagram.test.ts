import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import * as engine from "./index";

// The README's first diagram names the package's functions. A rename that
// forgot the picture would leave it describing code that no longer exists.
describe("the README's cost diagram", () => {
  it("names only functions the package exports", () => {
    const readme = readFileSync(fileURLToPath(new URL("../README.md", import.meta.url)), "utf8");
    const first = readme.split("```mermaid")[1].split("```")[0];
    const named = [...first.matchAll(/(\w+)\(\)/g)].map((m) => m[1]);
    expect(named.length).toBeGreaterThan(8);
    const missing = named.filter((n) => typeof (engine as Record<string, unknown>)[n] !== "function");
    expect(missing).toEqual([]);
  });
});
