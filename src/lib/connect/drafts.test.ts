// @vitest-environment node
import { describe, expect, it } from "vitest";
import { draftChanges } from "@/lib/assistant/tools";
import { getTrip } from "@/lib/demo-data";
import type { PlaceSearchResult } from "@/lib/types";
import { countChanges, decideDraft, recheckDraft } from "./drafts";

const trip = { ...getTrip("nyc-weekender"), revision: 4 };
const place: PlaceSearchResult = { fsqPlaceId: "new-place", name: "Corner Bakery", address: "1 Main St", neighborhood: "SoHo", coordinates: [-74, 40.7], category: "Eat" };
const known = new Map([[place.fsqPlaceId, place]]);

describe("draftChanges for a connected app", () => {
  it("uses only places the server found, whatever id the app sends", () => {
    const changes = draftChanges(trip, known, { summary: "Breakfast", places: [{ id: "new-place", day: trip.startDate }, { id: "made-up" }] });
    expect(changes.places.map((item) => item.name)).toEqual(["Corner Bakery"]);
    expect(changes.note).toContain("made-up");
  });

  it("drops notes for days outside the trip", () => {
    const changes = draftChanges(trip, known, { summary: "", dayNotes: [{ day: "1999-01-01", note: "x" }] });
    expect(countChanges(changes)).toBe(0);
  });
});

describe("recheckDraft", () => {
  const changes = draftChanges(trip, known, { summary: "Breakfast", places: [{ id: "new-place", day: trip.startDate }] });

  it("is current while the trip hasn't moved", () => {
    const result = recheckDraft(trip, changes, 4);
    expect(result.stale).toBe(false);
    expect(countChanges(result.changes)).toBe(1);
  });

  it("flags a stale draft and spots places added since", () => {
    const later = { ...trip, revision: 5, places: [...trip.places, { ...trip.places[0], id: "p-new", fsqPlaceId: "new-place", plannedDate: trip.startDate }] };
    const result = recheckDraft(later, changes, 4);
    expect(result.stale).toBe(true);
    expect(result.changes.places[0].alreadyInTrip).toBe(true);
    expect(countChanges(result.changes)).toBe(0);
  });

  it("warns when the trip's dates moved away from the draft", () => {
    const result = recheckDraft({ ...trip, startDate: "2030-01-01", endDate: "2030-01-03" }, changes, 4);
    expect(result.changes.issues?.length).toBeGreaterThan(0);
  });
});

it("lets only one person take a draft", async () => {
  const results = [[{ id: "d" }], []];
  const db = { update: () => ({ set: () => ({ where: () => ({ returning: async () => results.shift() }) }) }) } as never;
  const input = { tripId: "t", draftId: "d", userId: "u", status: "applied" as const };
  expect(await decideDraft(db, input)).toBe(true);
  expect(await decideDraft(db, input)).toBe(false);
});
