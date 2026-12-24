import { describe, expect, it } from "vitest";
import type { Flight } from "@/lib/types";
import { connectionTarget, nextJourneyAfter } from "./check";

const journey = (id: string, plannedDate: string, departureTime: string, extra: Partial<Flight> = {}): Flight => ({
  id, mode: "flight", plannedDate, arrivalDate: plannedDate, airline: "AC", flightNumber: "856", departureAirport: "YYZ", arrivalAirport: "LHR", departureTime, arrivalTime: "23:00", ...extra,
});

describe("nextJourneyAfter", () => {
  it("finds the next journey within a day of landing", () => {
    const first = journey("a", "2026-05-01", "18:00", { arrivalDate: "2026-05-02" });
    const onward = journey("b", "2026-05-02", "09:00", { departureAirport: "LHR" });
    const later = journey("c", "2026-05-09", "12:00");
    expect(nextJourneyAfter([later, onward, first], first)?.id).toBe("b");
  });

  it("ignores journeys long after landing", () => {
    const first = journey("a", "2026-05-01", "08:00");
    expect(nextJourneyAfter([first, journey("c", "2026-05-09", "12:00")], first)).toBeNull();
  });
});

describe("connectionTarget", () => {
  it("turns the airport-local departure into an instant", async () => {
    const target = await connectionTarget(journey("b", "2026-05-02", "09:00", { departureAirport: "lhr", arrivalAirport: "CDG", airline: "BA", flightNumber: "BA 304", arrivalTime: "11:20" }));
    expect(target).toEqual({ refId: "b", label: "BA BA 304", departureAirport: "LHR", departure: "2026-05-02T08:00:00Z" });
  });

  it("has nothing to offer for ground journeys", async () => {
    expect(await connectionTarget(journey("t", "2026-05-02", "09:00", { mode: "train" }))).toBeNull();
    expect(await connectionTarget(null)).toBeNull();
  });
});
