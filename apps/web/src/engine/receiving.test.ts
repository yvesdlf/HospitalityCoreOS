import { describe, expect, it } from "vitest";
import { receivingVariance } from "./receiving";

describe("what a delivery leaves owed (PUR-003)", () => {
  it("counts only accepted goods against the order", () => {
    expect(receivingVariance(10, 8, 2)).toEqual({ kind: "SHORT", amount: 4 });
  });
  it("says when more came than was owed", () => {
    expect(receivingVariance(4, 5, 0)).toEqual({ kind: "OVER", amount: 1 });
  });
  it("is exact, and subtracts in decimal", () => {
    expect(receivingVariance(4, 4, 0)).toEqual({ kind: "EXACT", amount: 0 });
    expect(receivingVariance(4, 2.87, 0)).toEqual({ kind: "SHORT", amount: 1.13 });
  });
});
