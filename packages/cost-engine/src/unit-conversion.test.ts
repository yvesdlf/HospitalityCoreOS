import { Decimal } from "decimal.js";
import { describe, expect, it } from "vitest";
import {
  convertQuantity,
  convertUnit,
  normaliseUnit,
  unresolvedMessage,
  type ProductConversion,
} from "./unit-conversion";

/** 1 bunch of coriander, weighed. The case the brief is actually about. */
const BUNCH: ProductConversion = { fromUnit: "bunch", toUnit: "g", factor: "80" };
const EGG: ProductConversion = { fromUnit: "egg", toUnit: "g", factor: "55" };

const factor = (r: ReturnType<typeof convertUnit>) =>
  r.ok ? r.factor.toString() : `unresolved:${r.from}->${r.to}`;

describe("normaliseUnit", () => {
  it("folds the spellings the workbooks and price lists actually use", () => {
    expect(["Gr", "GRAMS", " g ", "gramme"].map(normaliseUnit)).toEqual(["g", "g", "g", "g"]);
    expect(["Litre", "LTR", "l"].map(normaliseUnit)).toEqual(["l", "l", "l"]);
  });

  it("leaves a unit it does not know alone rather than rejecting it", () => {
    // "bunch" is a perfectly good unit. It just has no general conversion.
    expect(normaliseUnit("Bunch")).toBe("bunch");
  });

  it("treats a missing unit as missing, not as a unit called empty", () => {
    expect(normaliseUnit(null)).toBe("");
    expect(normaliseUnit("   ")).toBe("");
  });
});

describe("convertUnit — the same unit", () => {
  it("does no arithmetic at all", () => {
    const r = convertUnit("kg", "kg");
    expect(r.ok && r.via).toBe("identical");
    expect(factor(r)).toBe("1");
  });

  it("matches across spellings", () => {
    expect(convertUnit("Gr", "grams").ok).toBe(true);
  });
});

describe("convertUnit — physics", () => {
  it("converts mass", () => {
    expect(factor(convertUnit("kg", "g"))).toBe("1000");
    expect(factor(convertUnit("g", "kg"))).toBe("0.001");
    expect(factor(convertUnit("mg", "g"))).toBe("0.001");
  });

  it("converts volume", () => {
    expect(factor(convertUnit("l", "ml"))).toBe("1000");
    expect(factor(convertUnit("cl", "ml"))).toBe("10");
  });

  it("marks it as the global route, not the product's", () => {
    const r = convertUnit("kg", "g", { conversions: [BUNCH] });
    expect(r.ok && r.via).toBe("global");
  });

  /*
   * The defect this whole file exists for. Before it, a 0.2 kg line against a
   * product priced per gram was costed as 0.2 — a thousandth of the truth,
   * with nothing said.
   */
  it("is the thousand-fold error that costing used to make silently", () => {
    const r = convertQuantity("0.2", "kg", "g");
    expect(r.ok && r.quantity?.toString()).toBe("200");
  });

  it("refuses to cross mass and volume without a density", () => {
    expect(convertUnit("l", "kg").ok).toBe(false);
  });
});

describe("convertUnit — this product's own", () => {
  it("converts a bunch, which no amount of general knowledge can do", () => {
    const r = convertUnit("bunch", "g", { conversions: [BUNCH, EGG] });
    expect(r.ok && r.via).toBe("product");
    expect(factor(r)).toBe("80");
  });

  it("works in the direction nobody wrote down", () => {
    // Making somebody record both rows is how the second disagrees with the first.
    expect(factor(convertUnit("g", "bunch", { conversions: [BUNCH] }))).toBe("0.0125");
  });

  it("reaches a unit the row does not name, through the global table", () => {
    // 1 bunch = 80 g, and the line is in kg: bunch > g > kg. PRD-002 asks for
    // chains; this used to be refused as an admitted gap.
    const r = convertUnit("bunch", "kg", { conversions: [BUNCH] });
    expect(r.ok && r.via).toBe("chain");
    expect(factor(r)).toBe("0.08");
    expect(r.ok && r.path).toEqual(["bunch", "g", "kg"]);
  });

  it("chains a box of bunches to grams, and back — PRD-002", () => {
    const BOX: ProductConversion = { fromUnit: "ea", toUnit: "bunch", factor: "5" };
    expect(factor(convertUnit("ea", "g", { conversions: [BOX, BUNCH] }))).toBe("400");
    expect(factor(convertUnit("ea", "kg", { conversions: [BOX, BUNCH] }))).toBe("0.4");
    expect(factor(convertUnit("g", "ea", { conversions: [BOX, BUNCH] }))).toBe("0.0025");
  });

  it("chains through density: a bottle of oil to kilograms", () => {
    // 1 btl = 750 ml, and 0.92 g/ml: 690 g, 0.69 kg.
    const BTL: ProductConversion = { fromUnit: "btl", toUnit: "ml", factor: "750" };
    expect(factor(convertUnit("btl", "kg", { conversions: [BTL], densityGPerMl: "0.92" }))).toBe("0.69");
  });

  it("does not let a mistyped row redefine physics inside a chain", () => {
    // "1 kg = 100 g" typed against the product. bunch > g > kg must still use
    // the real kilogram.
    const WRONG: ProductConversion = { fromUnit: "kg", toUnit: "g", factor: "100" };
    expect(factor(convertUnit("bunch", "kg", { conversions: [WRONG, BUNCH] }))).toBe("0.08");
  });

  it("still refuses where no chain exists, and says what is missing", () => {
    const BOX: ProductConversion = { fromUnit: "ea", toUnit: "bunch", factor: "5" };
    const r = convertUnit("ea", "g", { conversions: [BOX] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(unresolvedMessage(r)).toMatch(/ea to g/);
  });

  it("ignores a row that cannot be a factor", () => {
    const junk: ProductConversion[] = [
      { fromUnit: "bunch", toUnit: "g", factor: "0" },
      { fromUnit: "bunch", toUnit: "g", factor: "-5" },
    ];
    expect(convertUnit("bunch", "g", { conversions: junk }).ok).toBe(false);
  });

  it("does not let a venue redefine the kilogram", () => {
    // Global is tried first precisely so a typo here cannot rewrite physics.
    const wrong: ProductConversion[] = [{ fromUnit: "kg", toUnit: "g", factor: "100" }];
    expect(factor(convertUnit("kg", "g", { conversions: wrong }))).toBe("1000");
  });
});

describe("convertUnit — density", () => {
  // Honey: 1 ml weighs about 1.42 g.
  const honey = { densityGPerMl: "1.42" };

  it("crosses volume to mass", () => {
    expect(factor(convertUnit("ml", "g", honey))).toBe("1.42");
    expect(factor(convertUnit("l", "g", honey))).toBe("1420");
  });

  it("crosses mass to volume", () => {
    expect(factor(convertUnit("g", "ml", honey))).toBe(new Decimal(1).dividedBy("1.42").toString());
  });

  it("goes through the base units, so kg to l needs no second rule", () => {
    expect(factor(convertUnit("kg", "l", honey))).toBe(
      new Decimal(1000).dividedBy("1.42").dividedBy(1000).toString(),
    );
  });

  it("is only consulted after the product's own measurements", () => {
    const measured: ProductConversion[] = [{ fromUnit: "ml", toUnit: "g", factor: "1.5" }];
    const r = convertUnit("ml", "g", { ...honey, conversions: measured });
    expect(r.ok && r.via).toBe("product");
    expect(factor(r)).toBe("1.5");
  });

  it("ignores a density that is not a positive number", () => {
    expect(convertUnit("ml", "g", { densityGPerMl: "0" }).ok).toBe(false);
    expect(convertUnit("ml", "g", { densityGPerMl: null }).ok).toBe(false);
  });
});

describe("convertUnit — saying so", () => {
  it("refuses rather than guessing, and names both units", () => {
    const r = convertUnit("bunch", "piece");
    expect(r).toEqual({ ok: false, reason: "unresolved", from: "bunch", to: "piece" });
  });

  /*
   * A blank unit meeting a blank unit must not come out as a factor of 1.
   * "No unit recorded" is not "the same unit", and treating it as one is the
   * same mistake as a count sheet treating a blank as a zero.
   */
  it("does not let two missing units agree with each other", () => {
    expect(convertUnit(null, null).ok).toBe(false);
    expect(convertUnit("", "g").ok).toBe(false);
  });

  it("gives the screen something a person can act on", () => {
    expect(unresolvedMessage({ from: "bunch", to: "g" }))
      .toBe("No way to convert bunch to g. Record a conversion for this product.");
    expect(unresolvedMessage({ from: "", to: "g" })).toContain("(no unit)");
  });

  it("returns no quantity when it cannot convert, rather than zero", () => {
    const r = convertQuantity("5", "bunch", "piece");
    expect(r.ok).toBe(false);
    expect("quantity" in r && r.quantity).toBeFalsy();
  });
});

describe("convertQuantity", () => {
  it("multiplies in decimal, not in binary floating point", () => {
    // 0.1 * 3 is 0.30000000000000004 as a float. A stock report showing that
    // reads as broken — AGENTS.md section 3.
    expect(convertQuantity("0.0001", "kg", "g").quantity?.toString()).toBe("0.1");
    expect(convertQuantity("3", "bunch", "g", { conversions: [BUNCH] }).quantity?.toString())
      .toBe("240");
  });
});

/*
 * CST-008: one table of fixtures for every unit the ticket names. A case of
 * coriander (ea) holds 5 bunches, a bunch weighs 80 g, a bottle of stock (ea)
 * holds 1 l. Each row is checked in both directions, and the two factors must
 * multiply to exactly one: a chain that loses a digit in decimal shows up
 * here, where a single direction would hide it.
 */
describe("conversion fixtures — CST-008", () => {
  const CASE: ProductConversion = { fromUnit: "ea", toUnit: "bunch", factor: "5" };
  const BOTTLE: ProductConversion = { fromUnit: "ea", toUnit: "l", factor: "1" };
  const herbs = { conversions: [CASE, BUNCH] };
  const stock = { conversions: [BOTTLE] };

  const fixtures: [string, string, string, object | undefined, string][] = [
    ["g", "kg", "0.001", undefined, "global"],
    ["ml", "l", "0.001", undefined, "global"],
    ["l", "ml", "1000", undefined, "global"],
    ["bunch", "g", "80", herbs, "product"],
    ["bunch", "kg", "0.08", herbs, "chain"],
    ["ea", "bunch", "5", herbs, "product"],
    ["ea", "g", "400", herbs, "chain"],
    ["ea", "kg", "0.4", herbs, "chain"],
    ["ea", "l", "1", stock, "product"],
    ["ea", "ml", "1000", stock, "chain"],
  ];

  it.each(fixtures)("%s to %s is %s", (from, to, expected, ctx, via) => {
    const there = convertUnit(from, to, ctx);
    const back = convertUnit(to, from, ctx);
    expect(factor(there)).toBe(expected);
    expect(there.ok && there.via).toBe(via);
    expect(there.ok && back.ok && there.factor.times(back.factor).toString()).toBe("1");
  });

  it("does not invent a crossing between a weighed and a poured ea", () => {
    // Herbs and stock both count in "ea", but nothing relates grams to litres
    // without a density, so the two products' rows must not combine.
    expect(convertUnit("bunch", "ml", herbs).ok).toBe(false);
    expect(convertUnit("ea", "g", stock).ok).toBe(false);
  });
});
