import { describe, expect, it } from "vitest";
import { PRODUCT_NAME } from "@hcos/shared";

describe("scaffold", () => {
  it("exposes the product name", () => {
    expect(PRODUCT_NAME).toBe("Hospitality Core OS");
  });
});
