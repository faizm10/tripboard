import { describe, expect, it } from "vitest";
import { detectFlightIssues } from "./detect";
import type { FlightStatus } from "./providers/flight-status";

const base: FlightStatus = {
  ident: "AC856", date: "2026-05-01", status: "scheduled", origin: "YYZ", destination: "LHR",
  scheduledDeparture: "2026-05-01T22:00:00Z", scheduledArrival: "2026-05-02T05:00:00Z", source: "test", fetchedAt: "2026-05-01T12:00:00Z",
};
const run = (status: Partial<FlightStatus>, extra: Partial<Parameters<typeof detectFlightIssues>[0]> = {}) =>
  detectFlightIssues({ refId: "j1", label: "AC 856", status: { ...base, ...status }, ...extra });

describe("detectFlightIssues", () => {
  it("is quiet for an on-time flight", () => {
    expect(run({})).toEqual([]);
  });

  it("raises a cancellation and nothing else", () => {
    expect(run({ status: "cancelled", estimatedDeparture: "2026-05-02T02:00:00Z" })).toMatchObject([{ kind: "cancelled", severity: "critical", fingerprint: "journey:j1:cancelled" }]);
  });

  it("buckets delays so each extra half hour alerts once", () => {
    const first = run({ status: "delayed", estimatedDeparture: "2026-05-01T22:40:00Z" });
    const later = run({ status: "delayed", estimatedDeparture: "2026-05-01T22:55:00Z" });
    const worse = run({ status: "delayed", estimatedDeparture: "2026-05-01T23:05:00Z" });
    expect(first[0]).toMatchObject({ kind: "delay", severity: "warning", fingerprint: "journey:j1:delay:30" });
    expect(later[0].fingerprint).toBe(first[0].fingerprint);
    expect(worse[0].fingerprint).toBe("journey:j1:delay:60");
  });

  it("calls a two-hour delay critical", () => {
    expect(run({ status: "delayed", estimatedDeparture: "2026-05-02T00:10:00Z" })[0]).toMatchObject({ severity: "critical" });
  });

  it("notices a gate change before departure", () => {
    expect(run({ departureGate: "D41" }, { previous: { ...base, departureGate: "D12" } })).toMatchObject([{ kind: "gate_change", severity: "info", title: "AC 856 now leaves from gate D41" }]);
  });

  it("warns about a connection squeezed by a late arrival", () => {
    const next = { refId: "j2", label: "BA 1442", departureAirport: "LHR", departure: "2026-05-02T06:30:00Z" };
    const issues = run({ estimatedArrival: "2026-05-02T06:05:00Z" }, { next });
    expect(issues).toMatchObject([{ kind: "connection_risk", severity: "critical", title: "Tight connection to BA 1442" }]);
    const missed = run({ estimatedArrival: "2026-05-02T06:45:00Z" }, { next });
    expect(missed[0].title).toBe("You'll miss BA 1442");
  });

  it("ignores a next journey that leaves from another airport", () => {
    expect(run({ estimatedArrival: "2026-05-02T06:05:00Z" }, { next: { refId: "j2", label: "Eurostar", departureAirport: "STP", departure: "2026-05-02T06:30:00Z" } })).toEqual([]);
  });
});
