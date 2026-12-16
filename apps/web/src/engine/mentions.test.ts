import { describe, expect, it } from "vitest";
import { findMentions } from "./mentions";

const people = [
  { userId: "u1", email: "Sam.Cook@venue.test" },
  { userId: "u2", email: "gm@venue.test" },
  { userId: "u3", email: null },
];

describe("a mention", () => {
  it("matches a member by the part of their email before the @, in any case", () => {
    expect(findMentions("@sam.cook and @GM, can you check?", people).userIds).toEqual(["u1", "u2"]);
  });
  it("names each person once, and ignores a full stop after the name", () => {
    expect(findMentions("@gm. Then @gm again", people).userIds).toEqual(["u2"]);
  });
  it("reports a name that is nobody, rather than dropping it", () => {
    expect(findMentions("@chef please", people)).toEqual({ userIds: [], unknown: ["chef"] });
  });
  it("is not an email address written in the text", () => {
    expect(findMentions("write to orders@gm.test", people).userIds).toEqual([]);
  });
});
