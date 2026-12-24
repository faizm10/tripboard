import { describe, expect, it } from "vitest";
import { describeFlightState, openIncidents, relativeTime, sortIncidents, type TripGuardIncident } from "./view";

const incident = (id: string, severity: TripGuardIncident["severity"], status: TripGuardIncident["status"], detectedAt: string): TripGuardIncident => ({ id, kind: "delay", severity, status, detectedAt, title: id, detail: "", subjectKey: "journey:a" });

describe("TripGuard view helpers", () => {
  it("puts open, severe, recent problems first", () => {
    const sorted = sortIncidents([
      incident("old-info", "info", "open", "2026-05-01T00:00:00Z"),
      incident("resolved", "critical", "resolved", "2026-05-03T00:00:00Z"),
      incident("critical", "critical", "open", "2026-05-01T00:00:00Z"),
      incident("new-info", "info", "open", "2026-05-02T00:00:00Z"),
    ]);
    expect(sorted.map((item) => item.id)).toEqual(["critical", "new-info", "old-info", "resolved"]);
    expect(openIncidents({ enabled: true, checks: [], incidents: sorted }).map((item) => item.id)).not.toContain("resolved");
  });

  it("describes the last status seen", () => {
    expect(describeFlightState({ status: { status: "delayed", departureGate: "D41", source: "FlightAware" } })).toBe("Delayed · gate D41 · via FlightAware");
    expect(describeFlightState(null)).toBeNull();
  });

  it("writes compact relative times", () => {
    const now = Date.parse("2026-05-01T12:00:00Z");
    expect(relativeTime("2026-05-01T12:12:00Z", now)).toBe("in 12 min");
    expect(relativeTime("2026-05-01T09:00:00Z", now)).toBe("3 h ago");
    expect(relativeTime("2026-05-01T12:00:20Z", now)).toBe("just now");
    expect(relativeTime(null, now)).toBe("");
  });
});
