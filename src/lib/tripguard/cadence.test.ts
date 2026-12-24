import { describe, expect, it } from "vitest";
import { nextSlowCheck, retryAfterFailure } from "./cadence";

const at = (iso: string) => new Date(iso);

describe("nextSlowCheck", () => {
  it("checks weather twice a day and travel advice daily", () => {
    const now = at("2026-05-01T00:00:00Z");
    expect(nextSlowCheck("weather", now).toISOString()).toBe("2026-05-01T12:00:00.000Z");
    expect(nextSlowCheck("advisory", now).toISOString()).toBe("2026-05-02T00:00:00.000Z");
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
