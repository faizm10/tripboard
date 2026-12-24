import { describe, expect, it } from "vitest";
import { changeOpSchema } from "@/lib/agent/change-set";
import type { Flight, HotelStay } from "@/lib/types";
import { airportLocal } from "./local-time";
import { draftRecoveryOptions, needsRecovery, withOps, type LocalDeparture } from "./options";

const journey: Flight = { id: "11111111-1111-4111-8111-111111111111", mode: "flight", plannedDate: "2026-05-01", arrivalDate: "2026-05-02", airline: "Air Canada", flightNumber: "AC 856", departureAirport: "YYZ", arrivalAirport: "LHR", departureTime: "18:30", arrivalTime: "06:40" };
const onward: Flight = { id: "22222222-2222-4222-8222-222222222222", mode: "flight", plannedDate: "2026-05-02", arrivalDate: "2026-05-02", airline: "British Airways", flightNumber: "BA 304", departureAirport: "LHR", arrivalAirport: "CDG", departureTime: "09:00", arrivalTime: "11:15" };
const hotel = { id: "h1", name: "The Hoxton", startDate: "2026-05-02", endDate: "2026-05-05", status: "booked" } as unknown as HotelStay;

const departure = (ident: string, plannedDate: string, departureTime: string, arrivalDate: string, arrivalTime: string): LocalDeparture => ({
  ident, origin: "YYZ", destination: "LHR", departure: "2026-05-01T00:00:00Z", source: "FlightAware", local: { plannedDate, departureTime, arrivalDate, arrivalTime },
});

describe("draftRecoveryOptions", () => {
  it("offers later flights, never the cancelled one, then contacting the airline", () => {
    const draft = draftRecoveryOptions({
      kind: "cancelled",
      journey,
      flights: [journey, onward],
      hotels: [hotel],
      departures: [departure("AC856", "2026-05-01", "18:30", "2026-05-02", "06:40"), departure("AC858", "2026-05-01", "21:00", "2026-05-02", "09:10"), departure("WS2", "2026-05-02", "19:00", "2026-05-03", "07:00")],
    });
    expect(draft.summary).toBe("Air Canada AC 856 is cancelled. TripGuard found 2 later flights on the same route.");
    expect(draft.options.map((option) => option.id)).toEqual(["rebook-1", "rebook-2", "contact"]);
    const [same, other] = draft.options;
    expect(same.ops[0]).toMatchObject({ op: "update_journey", airline: "Air Canada", flightNumber: "AC858", departureTime: "21:00", arrivalTime: "09:10" });
    expect(same.issues).toMatchObject([{ severity: "error", code: "misses_onward" }]);
    expect(other.title).toBe("WS2 at 19:00 on 2026-05-02");
    expect(other.ops[0]).toMatchObject({ airline: "WS" });
    expect(other.issues.map((issue) => issue.code)).toContain("late_check_in");
  });

  it("explains what to do when there are no later flights", () => {
    const draft = draftRecoveryOptions({ kind: "delay", journey, flights: [journey], hotels: [], departures: [] });
    expect(draft.summary).toBe("Air Canada AC 856 is badly delayed.");
    expect(draft.options.map((option) => option.id)).toEqual(["contact", "keep"]);
  });

  it("frames connection risks around protecting the connection", () => {
    const draft = draftRecoveryOptions({ kind: "connection_risk", journey: onward, flights: [journey, onward], hotels: [], departures: [] });
    expect(draft.options[0].title).toBe("Ask the airline to protect your connection");
  });
});

describe("recovery helpers", () => {
  it("drafts plans only for serious disruptions", () => {
    expect(needsRecovery("cancelled", "critical")).toBe(true);
    expect(needsRecovery("delay", "warning")).toBe(false);
    expect(needsRecovery("delay", "critical")).toBe(true);
    expect(needsRecovery("gate_change", "info")).toBe(false);
  });

  it("spots tight onward connections after a rebooking", async () => {
    const { onwardIssues } = await import("./options");
    expect(onwardIssues({ ...journey, arrivalTime: "08:20" }, [journey, onward])).toMatchObject([{ code: "tight_onward", message: "Only 40 minutes to make British Airways BA 304." }]);
    expect(onwardIssues({ ...journey, arrivalTime: "06:40" }, [journey, onward])).toEqual([]);
  });

  it("applies journey edits to a copy", () => {
    const op = { op: "update_journey" as const, journeyId: journey.id, airline: "Air Canada", flightNumber: "AC858", plannedDate: "2026-05-01", arrivalDate: "2026-05-02", departureTime: "21:00", arrivalTime: "09:10" };
    const flights = [journey, onward];
    expect(changeOpSchema.parse(op)).toEqual(op);
    expect(changeOpSchema.safeParse({ ...op, departureTime: "9pm" }).success).toBe(false);
    expect(withOps(flights, [op])[0]).toMatchObject({ flightNumber: "AC858", departureTime: "21:00" });
    expect(flights[0].flightNumber).toBe("AC 856");
  });

  it("converts instants to airport wall-clock time", async () => {
    expect(await airportLocal("2026-05-01T22:30:00Z", "yyz")).toEqual({ date: "2026-05-01", time: "18:30" });
    expect(await airportLocal("2026-05-02T05:40:00Z", "LHR")).toEqual({ date: "2026-05-02", time: "06:40" });
    expect(await airportLocal("not a time", "LHR")).toBeNull();
  });
});
