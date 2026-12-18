import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
// @ts-expect-error: a plain-JS script with no type declarations.
import { EDGE_COPIES, forDeno } from "../../../../../scripts/sync-edge-engine.mjs";

/*
 * The scheduled Simphony run imports a copy of the engine, because Deno
 * cannot reach apps/web. A copy that drifted would mean the browser and the
 * server ran different rules for the same connection, so the copy is checked
 * here: run `node scripts/sync-edge-engine.mjs` after changing either file.
 */
const root = join(__dirname, "../../../../..");

describe("the scheduled function's copy of the engine", () => {
  for (const [from, to] of EDGE_COPIES as [string, string][]) {
    it(`${to} matches ${from}`, () => {
      expect(readFileSync(join(root, to), "utf8")).toBe(forDeno(readFileSync(join(root, from), "utf8")));
    });
  }
});
