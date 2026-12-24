import { describe, expect, it } from "vitest";
import { groupVotes, leadingOption, toggleVoteIn } from "@/lib/votes";

describe("groupVotes", () => {
  it("collects voters per place", () => {
    expect(groupVotes([{ placeId: "p1", userId: "a", name: "Ana" }, { placeId: "p1", userId: "b", name: "Ben" }])).toEqual({ p1: [{ userId: "a", name: "Ana" }, { userId: "b", name: "Ben" }] });
  });
});

describe("toggleVoteIn", () => {
  it("adds then removes a vote without mutating the original", () => {
    const start = {};
    const added = toggleVoteIn(start, "p1", { userId: "a", name: "Ana" });
    expect(added).toEqual({ p1: [{ userId: "a", name: "Ana" }] });
    expect(start).toEqual({});
    expect(toggleVoteIn(added, "p1", { userId: "a", name: "Ana" })).toEqual({});
  });
});

describe("leadingOption", () => {
  it("names the clear favourite", () => {
    expect(leadingOption({ p1: [{ userId: "a", name: "A" }, { userId: "b", name: "B" }], p2: [{ userId: "c", name: "C" }] }, ["p1", "p2"])).toBe("p1");
  });

  it("has no leader on a tie or with no votes", () => {
    expect(leadingOption({ p1: [{ userId: "a", name: "A" }], p2: [{ userId: "b", name: "B" }] }, ["p1", "p2"])).toBeNull();
    expect(leadingOption({}, ["p1", "p2"])).toBeNull();
  });
});
