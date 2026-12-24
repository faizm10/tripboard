import { afterEach, describe, expect, it, vi } from "vitest";
import { adbTime, aeroDataBoxProvider, aeroDataBoxStatus } from "./aerodatabox";
import { flightAwareProvider, flightAwareStatus } from "./flightaware";

type AeroFlight = Parameters<typeof flightAwareStatus>[0];
const aero = (flight: Partial<AeroFlight>) => flight as AeroFlight;
import { flightStatusProvider, ProviderError } from "./flight-status";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function stubFetch(body: unknown, status = 200) {
  const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

describe("FlightAware", () => {
  it("reads flags before free text", () => {
    expect(flightAwareStatus(aero({ cancelled: true, status: "Scheduled" }))).toBe("cancelled");
    expect(flightAwareStatus(aero({ scheduled_out: "2026-05-01T17:00:00Z", estimated_out: "2026-05-01T17:40:00Z" }))).toBe("delayed");
    expect(flightAwareStatus(aero({ scheduled_out: "2026-05-01T17:00:00Z", actual_out: "2026-05-01T17:05:00Z" }))).toBe("departed");
  });

  it("picks the flight on the requested day and maps its fields", async () => {
    const fetch = stubFetch({ flights: [
      { ident_iata: "AC856", origin: { code_iata: "YYZ" }, destination: { code_iata: "LHR" }, scheduled_out: "2026-05-08T22:00:00Z" },
      { ident_iata: "AC856", origin: { code_iata: "YYZ" }, destination: { code_iata: "LHR" }, scheduled_out: "2026-05-01T22:00:00Z", estimated_out: "2026-05-01T22:45:00Z", gate_origin: "D41" },
    ] });
    const status = await flightAwareProvider("key").status({ ident: "AC856", date: "2026-05-01" });
    expect(String(fetch.mock.calls[0][0])).toContain("/flights/AC856?");
    expect(status).toMatchObject({ status: "delayed", origin: "YYZ", departureGate: "D41", estimatedDeparture: "2026-05-01T22:45:00Z", source: "FlightAware" });
  });

  it("marks rate limits as worth retrying", async () => {
    stubFetch({}, 429);
    await expect(flightAwareProvider("key").status({ ident: "AC856", date: "2026-05-01" })).rejects.toMatchObject({ name: "ProviderError", retryable: true });
  });

  it("returns nothing for an unknown flight", async () => {
    stubFetch({}, 404);
    expect(await flightAwareProvider("key").status({ ident: "ZZ1", date: "2026-05-01" })).toBeNull();
  });
});

describe("AeroDataBox", () => {
  it("normalises its UTC time format", () => {
    expect(adbTime({ utc: "2026-05-01 17:05Z" })).toBe("2026-05-01T17:05:00.000Z");
    expect(adbTime({ utc: "" })).toBeUndefined();
  });

  it("maps statuses", () => {
    expect(aeroDataBoxStatus({ status: "Canceled" })).toBe("cancelled");
    expect(aeroDataBoxStatus({ status: "EnRoute" })).toBe("departed");
    expect(aeroDataBoxStatus({ status: "Expected", departure: { scheduledTime: { utc: "2026-05-01 17:00Z" }, revisedTime: { utc: "2026-05-01 17:30Z" } } })).toBe("delayed");
  });

  it("lists departures to the right destination only", async () => {
    stubFetch({ departures: [
      { number: "AC 858", departure: { scheduledTime: { utc: "2026-05-02 01:00Z" } }, arrival: { airport: { iata: "LHR" }, scheduledTime: { utc: "2026-05-02 12:50Z" } } },
      { number: "AC 870", departure: { scheduledTime: { utc: "2026-05-02 02:00Z" } }, arrival: { airport: { iata: "CDG" } } },
    ] });
    const flights = await aeroDataBoxProvider("key", "aerodatabox.p.rapidapi.com").departures!({ origin: "YYZ", destination: "LHR", after: "2026-05-01T22:00:00Z", before: "2026-05-02T10:00:00Z" });
    expect(flights).toEqual([{ ident: "AC858", origin: "YYZ", destination: "LHR", departure: "2026-05-02T01:00:00.000Z", arrival: "2026-05-02T12:50:00.000Z", source: "AeroDataBox" }]);
  });
});

describe("flightStatusProvider", () => {
  it("is off without a key and prefers FlightAware unless told otherwise", async () => {
    vi.stubEnv("FLIGHTAWARE_API_KEY", "");
    vi.stubEnv("AERODATABOX_API_KEY", "");
    expect(await flightStatusProvider()).toBeNull();
    vi.stubEnv("FLIGHTAWARE_API_KEY", "fa");
    vi.stubEnv("AERODATABOX_API_KEY", "adb");
    expect((await flightStatusProvider())?.name).toBe("FlightAware");
    vi.stubEnv("FLIGHT_STATUS_PROVIDER", "aerodatabox");
    expect((await flightStatusProvider())?.name).toBe("AeroDataBox");
  });

  it("exposes retryability on errors", () => {
    expect(new ProviderError("x", 503, true).retryable).toBe(true);
  });
});
