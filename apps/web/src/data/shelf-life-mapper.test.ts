import { describe, expect, it } from "vitest";
import { subRecipeFromRow, subRecipeToRow } from "./mappers";

describe("a preparation's shelf life round-trips (SRF-005)", () => {
  it("reads and writes shelf_life_days, and blank stays blank", () => {
    expect(subRecipeFromRow({ id: "s", name: "x", shelf_life_days: 4 }).shelfLifeDays).toBe(4);
    expect(subRecipeFromRow({ id: "s", name: "x", shelf_life_days: null }).shelfLifeDays).toBeNull();
    expect(subRecipeToRow({ shelfLifeDays: 4 }).shelf_life_days).toBe(4);
    // null means "use the venue's default", which has to reach the database as null.
    expect(subRecipeToRow({ shelfLifeDays: null })).toHaveProperty("shelf_life_days", null);
    expect(subRecipeToRow({})).not.toHaveProperty("shelf_life_days");
  });
});
