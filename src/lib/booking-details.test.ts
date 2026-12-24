import { describe, expect, it } from "vitest";
import { bookingKey, detailsFor, saveBookingDetailsSchema, toDetailsMap, travelersOn } from "@/lib/booking-details";

const tripId = "6f1d7c1e-2a4b-4c3d-9e8f-0a1b2c3d4e5f";
const refId = "0a1b2c3d-4e5f-4a1b-8c2d-3e4f5a6b7c8d";

describe("saveBookingDetailsSchema", () => {
  it("uppercases and strips spaces from codes", () => {
    expect(saveBookingDetailsSchema.parse({ tripId, kind: "journey", refId, confirmationCode: " ab 12cd " }).confirmationCode).toBe("AB12CD");
  });

  it("rejects codes with punctuation", () => {
    expect(saveBookingDetailsSchema.safeParse({ tripId, kind: "journey", refId, confirmationCode: "AB/12" }).success).toBe(false);
  });
});

describe("booking detail lookups", () => {
  it("falls back to watched, unassigned defaults", () => {
    expect(detailsFor({}, "hotel", refId)).toMatchObject({ monitored: true, travelerIds: [], confirmationCode: "" });
  });

  it("keys details by kind and id", () => {
    const map = toDetailsMap([{ kind: "journey", refId, confirmationCode: "AB12CD", travelerIds: ["a"], source: "paste", monitored: true }]);
    expect(map[bookingKey("journey", refId)].confirmationCode).toBe("AB12CD");
  });

  it("treats a booking with nobody listed as everyone's", () => {
    const details = detailsFor({}, "journey", refId);
    expect(travelersOn(details, ["a", "b"])).toEqual(["a", "b"]);
    expect(travelersOn({ ...details, travelerIds: ["b", "gone"] }, ["a", "b"])).toEqual(["b"]);
  });
});
