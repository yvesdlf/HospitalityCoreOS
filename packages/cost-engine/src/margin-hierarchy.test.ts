import { describe, expect, it } from "vitest";
import { resolveSecurityMargin } from "./margin-hierarchy";
import { calculateCostWithMargin } from "./cost-engine";

const r = (s: Parameters<typeof resolveSecurityMargin>[0]) => {
  const m = resolveSecurityMargin(s);
  return `${m.percent.toString()} ${m.level}`;
};

describe("security margin precedence (CST-005)", () => {
  it("takes the recipe's over the category's over the organisation's", () => {
    expect(r({ recipe: 2, category: 5, organisation: 8 })).toBe("2 recipe");
    expect(r({ category: 5, organisation: 8 })).toBe("5 category");
    expect(r({ organisation: 8 })).toBe("8 organisation");
    expect(r({})).toBe("0 none");
  });

  it("treats a zero as a decision and a blank as silence", () => {
    expect(r({ recipe: 0, category: 5, organisation: 8 })).toBe("0 recipe");
    expect(r({ recipe: null, category: "", organisation: "3.5" })).toBe("3.5 organisation");
    expect(r({ recipe: "  ", category: "0", organisation: 8 })).toBe("0 category");
  });

  it("is exact in decimal, so the buffer on a cost is the buffer chosen", () => {
    const m = resolveSecurityMargin({ category: "7.5" });
    expect(calculateCostWithMargin("12.3456", m.percent).toFixed(4)).toBe("13.2715");
  });

  it("refuses a margin outside 0 to 100 rather than quietly using another number", () => {
    expect(() => resolveSecurityMargin({ recipe: -1 })).toThrow(RangeError);
    expect(() => resolveSecurityMargin({ category: 150 })).toThrow(/between 0 and 100/);
    expect(() => resolveSecurityMargin({ organisation: "five" })).toThrow(/must be a number/);
    // An invalid level below a valid one is still never reached.
    expect(r({ recipe: 4, organisation: -9 })).toBe("4 recipe");
  });
});
