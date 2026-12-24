import { describe, expect, it } from "vitest";
import { composeBrief, weatherLine } from "./compose";
import { briefZone, localClock } from "./run";

const base = { tripTitle: "London in May", date: "2026-05-02", dayNumber: 2, totalDays: 7, journeys: [], plans: [], notes: [], stayTonight: null, weather: null, alerts: [] };

describe("composeBrief", () => {
  it("leads with alerts, then journeys, weather, plans, notes and the hotel", () => {
    const brief = composeBrief({
      ...base,
      alerts: ["BA 304 is delayed 45 minutes"],
      journeys: [{ label: "BA 304", from: "LHR", to: "CDG", departs: "09:00", arrives: "11:15", date: "2026-05-02", arrivalDate: "2026-05-02" }],
      weather: { date: "2026-05-02", code: 61, high: 17.6, low: 9.2, rain: 4.4, snow: 0, gusts: 20 },
      plans: [{ time: "14:00", title: "Louvre" }, { time: null, title: "Dinner in Le Marais" }],
      notes: ["Museum pass in Sam's bag"],
      stayTonight: "Hôtel Henriette",
    });
    expect(brief.title).toBe("Day 2 of 7: Saturday, May 2");
    expect(brief.body.split("\n")).toEqual([
      "London in May",
      "Needs attention: BA 304 is delayed 45 minutes",
      "BA 304: LHR 09:00 → CDG 11:15",
      "Weather: Rain, 9–18°C, 4 mm of rain",
      "Today: 14:00 Louvre · Dinner in Le Marais",
      "Note: Museum pass in Sam's bag",
      "Tonight: Hôtel Henriette",
    ]);
  });

  it("calls an empty day a free day", () => {
    expect(composeBrief(base).body).toBe("London in May\nNothing planned yet. A free day.");
  });

  it("marks overnight arrivals", () => {
    expect(composeBrief({ ...base, journeys: [{ label: "AC 856", from: "YYZ", to: "LHR", departs: "18:30", arrives: "06:40", date: "2026-05-02", arrivalDate: "2026-05-03" }] }).body).toContain("(next day)");
  });

  it("skips weather it doesn't have", () => {
    expect(weatherLine(null)).toBeNull();
    expect(weatherLine({ date: "x", code: null, high: 20, low: 10, rain: 0, snow: 0, gusts: 0 })).toBe("10–20°C");
  });
});

describe("brief timing", () => {
  const journeys = [
    { departureAirport: "YYZ", arrivalAirport: "LHR", plannedDate: "2026-05-01", arrivalDate: "2026-05-02", departureTime: "18:30" },
    { departureAirport: "LHR", arrivalAirport: "NRT", plannedDate: "2026-05-05", arrivalDate: "2026-05-06", departureTime: "12:00" },
  ];

  it("follows the group across time zones", async () => {
    expect(await briefZone(journeys, "2026-05-01")).toBe("America/Toronto");
    expect(await briefZone(journeys, "2026-05-03")).toBe("Europe/London");
    expect(await briefZone(journeys, "2026-05-07")).toBe("Asia/Tokyo");
    expect(await briefZone([], "2026-05-07")).toBe("UTC");
  });

  it("reads the local date and hour", () => {
    expect(localClock("Asia/Tokyo", new Date("2026-05-06T22:15:00Z"))).toEqual({ date: "2026-05-07", hour: 7 });
  });
});
