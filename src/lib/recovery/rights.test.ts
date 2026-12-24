import { describe, expect, it } from "vitest";
import { distanceKm, passengerRights, rightsForJourney, type AirportInfo } from "./rights";

const airport = (iata: string, country: string, latitude: number, longitude: number): AirportInfo => ({ iata, country, latitude, longitude });
const YYZ = airport("YYZ", "CA", 43.68, -79.61);
const LHR = airport("LHR", "GB", 51.47, -0.45);
const CDG = airport("CDG", "FR", 49.01, 2.55);
const FCO = airport("FCO", "IT", 41.8, 12.25);
const JFK = airport("JFK", "US", 40.64, -73.78);
const LAX = airport("LAX", "US", 33.94, -118.41);
const NRT = airport("NRT", "JP", 35.77, 140.39);

const regimes = (notes: ReturnType<typeof passengerRights>) => notes.map((note) => `${note.regime}:${note.applies}`);

describe("passengerRights", () => {
  it("covers a Paris departure with EU rules and the right distance band", () => {
    const [eu] = passengerRights({ kind: "cancelled", from: CDG, to: FCO });
    expect(eu).toMatchObject({ regime: "EU261", applies: "yes" });
    expect(eu.points.join(" ")).toContain("€250");
    const [longHaul] = passengerRights({ kind: "delay", delayMinutes: 200, from: CDG, to: NRT });
    expect(longHaul.points.join(" ")).toContain("€600");
  });

  it("covers Toronto to London with APPR now and UK rules only on a UK or EU airline", () => {
    const notes = passengerRights({ kind: "delay", delayMinutes: 240, from: YYZ, to: LHR });
    expect(regimes(notes)).toEqual(["UK261:if-uk-or-eu-airline", "APPR:yes"]);
    expect(notes[1].points.join(" ")).toContain("CA$400");
  });

  it("covers London departures with UK rules in pounds", () => {
    const notes = passengerRights({ kind: "cancelled", from: LHR, to: JFK });
    expect(regimes(notes)).toEqual(["UK261:yes", "US DOT:yes"]);
    expect(notes[0].points.join(" ")).toContain("£520");
    expect(notes[1].points.join(" ")).toContain("6 hours");
  });

  it("uses the 3-hour domestic threshold for US refunds", () => {
    const notes = passengerRights({ kind: "cancelled", from: JFK, to: LAX });
    expect(regimes(notes)).toEqual(["US DOT:yes"]);
    expect(notes[0].points[0]).toContain("3 hours");
  });

  it("says nothing for flights no covered rules reach, or for gate changes", () => {
    expect(passengerRights({ kind: "cancelled", from: NRT, to: airport("ICN", "KR", 37.46, 126.44) })).toEqual([]);
    expect(passengerRights({ kind: "gate_change", from: CDG, to: FCO })).toEqual([]);
  });

  it("measures great-circle distances", () => {
    expect(distanceKm(CDG, FCO)).toBeGreaterThan(1050);
    expect(distanceKm(CDG, FCO)).toBeLessThan(1150);
  });

  it("looks airports up by code", async () => {
    expect((await rightsForJourney({ kind: "cancelled", departureAirport: "cdg", arrivalAirport: "FCO" }))[0].regime).toBe("EU261");
    expect(await rightsForJourney({ kind: "cancelled", departureAirport: "Paris", arrivalAirport: "FCO" })).toEqual([]);
  });
});
