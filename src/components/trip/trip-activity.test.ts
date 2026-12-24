import { describe, expect, it } from "vitest";
import { revisionMoved, unseenSince, type ActivityItem } from "@/components/trip/trip-activity";

const item = (id: string, actorId: string): ActivityItem => ({ id, actorId, actorName: actorId, summary: "added a place", createdAt: "2026-05-01T00:00:00Z" });

describe("unseen activity", () => {
  const items = [item("c", "ana"), item("b", "me"), item("a", "ana")];

  it("shows nothing until the first load sets the baseline", () => {
    expect(unseenSince(items, undefined, "me")).toEqual([]);
  });

  it("returns other people's changes newer than the baseline", () => {
    expect(unseenSince(items, "a", "me").map((entry) => entry.id)).toEqual(["c"]);
    expect(unseenSince(items, "c", "me")).toEqual([]);
  });

  it("treats everything as new when the trip had no activity on open", () => {
    expect(unseenSince(items, null, "me").map((entry) => entry.id)).toEqual(["c", "a"]);
  });
});

describe("revisionMoved", () => {
  it("waits for a first revision before reporting a move", () => {
    expect(revisionMoved(null, 4)).toBe(false);
    expect(revisionMoved(undefined, 4)).toBe(false);
  });

  it("reports a move only when the number changes", () => {
    expect(revisionMoved(4, 4)).toBe(false);
    expect(revisionMoved(4, 5)).toBe(true);
  });

  it("ignores a poll that couldn't read the revision", () => {
    expect(revisionMoved(4, null)).toBe(false);
  });
});
