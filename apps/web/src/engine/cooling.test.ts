import { describe, expect, it } from "vitest";
import { dueIn } from "./cooling";

describe("cooling countdown", () => {
  const now = Date.parse("2026-12-12T10:00:00Z");
  it("counts down to the reading and then counts how late it is", () => {
    expect(dueIn("2026-12-12T11:25:00Z", now)).toEqual({ text: "due in 1 h 25 min", late: false });
    expect(dueIn("2026-12-12T10:07:00Z", now)).toEqual({ text: "due in 7 min", late: false });
    expect(dueIn("2026-12-12T09:40:00Z", now)).toEqual({ text: "20 min overdue", late: true });
    expect(dueIn(null, now)).toBeNull();
  });
});
