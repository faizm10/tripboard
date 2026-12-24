import { describe, expect, it } from "vitest";
import type { ProposedChanges } from "@/lib/assistant/tools";
import { changeSetFromProposal, isStale } from "./change-set";

const proposal: ProposedChanges = {
  summary: "Day 2 and two costs",
  places: [{ fsqPlaceId: "g:1", name: "Katz's", address: "", neighborhood: "", coordinates: [0, 0], category: "Eat", reason: "", note: "Go early", plannedDate: "2026-04-11", alreadyInTrip: false }],
  dayNotes: [{ day: "2026-04-11", note: "Early start" }],
  agenda: "## Bookings\n- [ ] Jazz tickets",
  expenses: [{ title: "Tickets", amountCents: 4500, currency: "USD", paidBy: null, day: null }],
};

describe("changeSetFromProposal", () => {
  it("turns each part of a draft into a typed op", () => {
    const set = changeSetFromProposal(proposal, { tripId: "trip", baseRevision: 4 });
    expect(set.baseRevision).toBe(4);
    expect(set.ops.map((op) => op.op)).toEqual(["add_place", "add_day_note", "append_agenda", "add_expense"]);
    expect(set.ops[0]).toMatchObject({ fsqPlaceId: "g:1", plannedDate: "2026-04-11", note: "Go early" });
  });

  it("leaves out an empty agenda", () => {
    const set = changeSetFromProposal({ ...proposal, agenda: "" }, { tripId: "trip", baseRevision: 0 });
    expect(set.ops.some((op) => op.op === "append_agenda")).toBe(false);
  });
});

describe("isStale", () => {
  it("is stale once the trip has moved on", () => {
    expect(isStale({ baseRevision: 3 }, 3)).toBe(false);
    expect(isStale({ baseRevision: 3 }, 4)).toBe(true);
  });
});
