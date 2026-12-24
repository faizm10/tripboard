import { describe, expect, it } from "vitest";
import { nextFlightCheck, retryAfterFailure } from "./cadence";

const departure = new Date("2026-05-10T12:00:00Z");
const arrival = new Date("2026-05-10T20:00:00Z");
const at = (iso: string) => new Date(iso);

describe("nextFlightCheck", () => {
  it("checks daily far out, landing exactly on the 72-hour mark", () => {
    expect(nextFlightCheck(departure, arrival, at("2026-05-01T12:00:00Z"))?.toISOString()).toBe("2026-05-02T12:00:00.000Z");
    expect(nextFlightCheck(departure, arrival, at("2026-05-07T00:00:00Z"))?.toISOString()).toBe("2026-05-07T12:00:00.000Z");
  });

  it("speeds up as departure nears", () => {
    expect(nextFlightCheck(departure, arrival, at("2026-05-10T03:00:00Z"))?.toISOString()).toBe("2026-05-10T06:00:00.000Z");
    expect(nextFlightCheck(departure, arrival, at("2026-05-10T10:00:00Z"))?.toISOString()).toBe("2026-05-10T10:15:00.000Z");
  });

  it("keeps watching until two hours after landing, then stops", () => {
    expect(nextFlightCheck(departure, arrival, at("2026-05-10T21:00:00Z"))).not.toBeNull();
    expect(nextFlightCheck(departure, arrival, at("2026-05-10T22:30:00Z"))).toBeNull();
  });
});

describe("retryAfterFailure", () => {
  it("backs off and caps at two hours", () => {
    const now = at("2026-05-01T00:00:00Z");
    expect(retryAfterFailure(1, now).toISOString()).toBe("2026-05-01T00:05:00.000Z");
    expect(retryAfterFailure(3, now).toISOString()).toBe("2026-05-01T00:20:00.000Z");
    expect(retryAfterFailure(10, now).toISOString()).toBe("2026-05-01T02:00:00.000Z");
  });
});
