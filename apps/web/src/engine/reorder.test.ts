import { describe, expect, it } from "vitest";
import { reorderQuantity } from "./reorder";

describe("reorderQuantity (PUR-005)", () => {
  it("rounds a shortfall up to whole packs", () => {
    const r = reorderQuantity(3200, "g", { packQty: 5, packUnit: "kg", minimumPacks: null });
    expect(r).toMatchObject({ quantity: "5000", packs: 1 });
    expect(r.note).toMatch(/whole packs of 5 kg/);
  });

  it("raises an order to the supplier's minimum, in packs", () => {
    const r = reorderQuantity(800, "g", { packQty: 1000, packUnit: "g", minimumPacks: 3 });
    expect(r).toMatchObject({ quantity: "3000", packs: 3 });
    expect(r.note).toMatch(/minimum of 3 packs/);
  });

  it("leaves an exact number of packs alone, and says nothing", () => {
    expect(reorderQuantity(6, "kg", { packQty: 2, packUnit: "kg", minimumPacks: 2 }))
      .toEqual({ quantity: "6", packs: 3, note: null });
  });

  it("does not guess at a pack it cannot convert", () => {
    const r = reorderQuantity(750, "g", { packQty: 12, packUnit: "box", minimumPacks: 1 });
    expect(r.quantity).toBe("750");
    expect(r.packs).toBeNull();
    expect(r.note).toMatch(/cannot be converted/);
  });

  it("uses the product's own conversion when it has one", () => {
    const r = reorderQuantity(750, "g", { packQty: 1, packUnit: "box", minimumPacks: null },
      [{ fromUnit: "box", toUnit: "g", factor: "500" }]);
    expect(r).toMatchObject({ quantity: "1000", packs: 2 });
  });

  it("orders nothing when nothing is short, minimum or not", () => {
    expect(reorderQuantity(0, "g", { packQty: 1000, packUnit: "g", minimumPacks: 3 }).quantity).toBe("0");
  });

  it("keeps decimals exact", () => {
    expect(reorderQuantity("0.3", "kg", { packQty: 0.1, packUnit: "kg", minimumPacks: null }).quantity).toBe("0.3");
  });
});
