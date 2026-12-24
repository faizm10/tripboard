import { describe, expect, it } from "vitest";
import { demoTrips } from "@/lib/demo-data";
import type { Flight, HotelStay, Trip } from "@/lib/types";
import { hasErrors, verifyChangeSet, verifyItinerary } from "./verify";

const base: Trip = { ...demoTrips[0], startDate: "2026-04-10", endDate: "2026-04-13", flights: [], hotels: [], places: [] };

const flight = (overrides: Partial<Flight>): Flight => ({
  id: crypto.randomUUID(), mode: "flight", plannedDate: "2026-04-10", arrivalDate: "2026-04-10", airline: "AC", flightNumber: "1",
  departureAirport: "YYZ", arrivalAirport: "JFK", departureTime: "08:00", arrivalTime: "09:30", ...overrides,
});

const stay = (name: string, startDate: string, endDate: string, overrides: Partial<HotelStay> = {}): HotelStay => ({
  id: crypto.randomUUID(), name, address: "", coordinates: [0, 0], startDate, endDate, ...overrides,
});

describe("verifyChangeSet", () => {
  it("flags a place planned outside the trip as an error", () => {
    const issues = verifyChangeSet(base, { ops: [{ op: "add_place", fsqPlaceId: "g:1", name: "Katz's", plannedDate: "2026-05-01", note: "" }] });
    expect(issues.map((issue) => issue.code)).toEqual(["date_outside_trip"]);
    expect(hasErrors(issues)).toBe(true);
  });

  it("warns about duplicates and places already on that day", () => {
    const trip: Trip = { ...base, places: [{ ...demoTrips[0].places[0], fsqPlaceId: "g:1", plannedDate: "2026-04-11" }] };
    const op = { op: "add_place" as const, fsqPlaceId: "g:1", name: "Katz's", plannedDate: "2026-04-11", note: "" };
    const codes = verifyChangeSet(trip, { ops: [op, op] }).map((issue) => issue.code);
    expect(codes).toContain("duplicate_in_draft");
    expect(codes).toContain("already_in_trip");
  });

  it("warns when a cost isn't in the trip currency", () => {
    const trip: Trip = { ...base, finances: { currency: "CAD", people: [], expenses: [] } };
    const issues = verifyChangeSet(trip, { ops: [{ op: "add_expense", title: "Tickets", amountCents: 100, currency: "USD", paidBy: null, spentOn: null }] });
    expect(issues).toMatchObject([{ severity: "warning", code: "foreign_currency" }]);
  });

  it("passes a clean draft", () => {
    expect(verifyChangeSet(base, { ops: [{ op: "add_day_note", plannedDate: "2026-04-11", note: "Early start" }] })).toEqual([]);
  });
});

describe("verifyItinerary", () => {
  it("catches a journey that leaves before the previous one lands", () => {
    const trip = { ...base, flights: [flight({}), flight({ flightNumber: "2", departureAirport: "JFK", arrivalAirport: "BOS", departureTime: "09:00", arrivalTime: "10:00" })] };
    expect(verifyItinerary(trip).map((issue) => issue.code)).toContain("journey_overlap");
  });

  it("warns about a connection under an hour at the same airport", () => {
    const trip = { ...base, flights: [flight({}), flight({ flightNumber: "2", departureAirport: "JFK", arrivalAirport: "BOS", departureTime: "10:15", arrivalTime: "11:30" })] };
    expect(verifyItinerary(trip)).toMatchObject([{ code: "tight_connection", severity: "warning" }]);
  });

  it("finds double-booked and uncovered nights", () => {
    const trip = { ...base, hotels: [stay("Jane", "2026-04-10", "2026-04-11"), stay("Ace", "2026-04-11", "2026-04-11")] };
    const codes = verifyItinerary(trip).map((issue) => issue.code);
    expect(codes).toContain("double_booked_night");
    expect(codes).toContain("uncovered_nights");
  });

  it("ignores shortlisted hotels and needs no bed on the last day", () => {
    const trip = { ...base, hotels: [stay("Jane", "2026-04-10", "2026-04-12"), stay("Maybe", "2026-04-10", "2026-04-12", { status: "shortlisted" })] };
    expect(verifyItinerary(trip)).toEqual([]);
  });
});
