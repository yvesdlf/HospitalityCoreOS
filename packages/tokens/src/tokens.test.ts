import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contrast } from "./contrast.ts";
import { generateCss } from "./css.ts";
import { backgroundTokens, colorTokens, textTokens, themeNames, themes } from "./tokens.ts";

describe("contrast helper", () => {
  it("matches known WCAG values", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrast("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
  });
});

describe.each(themeNames)("%s theme", (name) => {
  const t = themes[name];

  it("defines every token as #rrggbb", () => {
    for (const token of colorTokens) expect(t[token], token).toMatch(/^#[0-9a-f]{6}$/);
  });

  it.each(textTokens)("%s reaches 4.5:1 on every background", (fg) => {
    for (const bg of backgroundTokens) {
      expect(contrast(t[fg], t[bg]), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("button label reaches 4.5:1 on primary and hover", () => {
    expect(contrast(t["text-on-action"], t["action-primary"])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t["text-on-action"], t["action-primary-hover"])).toBeGreaterThanOrEqual(4.5);
  });

  it("focus ring reaches 3:1 against the surfaces it outlines", () => {
    for (const bg of backgroundTokens) expect(contrast(t["focus-ring"], t[bg])).toBeGreaterThanOrEqual(3);
  });
});

describe("tokens.css", () => {
  it("is up to date with tokens.ts (run `pnpm --filter @hcos/tokens generate`)", () => {
    const onDisk = readFileSync(new URL("../tokens.css", import.meta.url), "utf8");
    expect(onDisk).toBe(generateCss());
  });
});
