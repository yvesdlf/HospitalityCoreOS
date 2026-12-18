import { describe, expect, it } from "vitest";
import { checkItems, makeKey } from "./checklist-items";

describe("checklist items (NOT-005)", () => {
  it("makes a key from the question, unique in the form", () => {
    expect(makeKey("Walk-in fridge temperature", [])).toBe("walk_in_fridge_temperature");
    expect(makeKey("Gas off?", ["gas_off"])).toBe("gas_off_2");
    expect(makeKey("Crème brûlée chilled", [])).toBe("creme_brulee_chilled");
  });

  it("says what the database would refuse", () => {
    expect(checkItems([])).toEqual(["A checklist needs at least one question."]);
    expect(checkItems([
      { key: "a", label: "", type: "text" },
      { key: "a", label: "Area", type: "choice", options: ["Bar", " "] },
      { key: "t", label: "Fridge", type: "temperature", min: 8, max: 5 },
    ])).toEqual([
      "Question 1 has no wording.",
      "Question 2 repeats the key a.",
      "Question 2 is a choice with fewer than two options.",
      "Question 3 has its lowest allowed value above its highest.",
    ]);
  });
});
