import { describe, expect, it } from "vitest";
import { samePlace, scoreExtraction, summarize, type ExpectedBookings } from "./score";

const expected: ExpectedBookings = {
  journeys: [{ departureAirport: "Porto", arrivalAirport: "Madrid", plannedDate: "2027-03-16", departureTime: "22:15", mode: "bus" }],
  hotels: [{ name: "Hostal Sol", startDate: "2027-03-17", endDate: "2027-03-19", confirmationCode: "HS-20931" }],
};
const journey = { mode: "bus" as const, plannedDate: "2027-03-16", arrivalDate: "2027-03-17", airline: "GreenLine", flightNumber: "1188", departureAirport: "Porto (Campanha bus terminal)", arrivalAirport: "Madrid Estacion Sur", departureTime: "22:15", arrivalTime: "07:40", confirmationCode: "" };
const hotel = { name: "Hostal Sol Madrid", address: "", startDate: "2027-03-17", endDate: "2027-03-19", confirmationCode: "HS-20931" };

describe("scoreExtraction", () => {
  it("matches free-text stations and scores pinned fields", () => {
    expect(scoreExtraction(expected, { journeys: [journey], hotels: [hotel] })).toMatchObject({ matched: 2, precision: 1, recall: 1, fieldAccuracy: 1, mistakes: [] });
  });

  it("names wrong fields, missed bookings and invented ones", () => {
    const score = scoreExtraction(expected, { journeys: [{ ...journey, departureTime: "10:15" }, { ...journey, plannedDate: "2027-03-20" }], hotels: [] });
    expect(score.recall).toBe(0.5);
    expect(score.precision).toBe(0.5);
    expect(score.mistakes).toEqual(expect.arrayContaining(["PORTO>MADRID@2027-03-16 departureTime: expected 22:15, got 10:15", "missed hotel 2027-03-17–2027-03-19"]));
  });

  it("counts an empty answer to an empty email as perfect", () => {
    expect(scoreExtraction({ journeys: [], hotels: [] }, { journeys: [], hotels: [] })).toMatchObject({ precision: 1, recall: 1, fieldAccuracy: 1 });
  });

  it("summarises across cases", () => {
    const perfect = scoreExtraction(expected, { journeys: [journey], hotels: [hotel] });
    const empty = scoreExtraction(expected, { journeys: [], hotels: [] });
    expect(summarize([perfect, empty])).toMatchObject({ cases: 2, recall: 0.5, precision: 1 });
  });

  it("compares places loosely", () => {
    expect(samePlace("YYZ", "yyz")).toBe(true);
    expect(samePlace("Porto", "")).toBe(false);
  });
});
