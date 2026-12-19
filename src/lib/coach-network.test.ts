import { describe, expect, it } from "vitest";
import { coachQuery, defaultTransitSource } from "@/lib/coach-network";

describe("coach network", () => {
  it("starts European and North American trips on Fernbus and leaves mixed trips local", () => {
    expect(defaultTransitSource(["France", "Italy"])).toBe("eu");
    expect(defaultTransitSource(["United States", "Canada"])).toBe("us");
    expect(defaultTransitSource(["France", "United States"])).toBe("local");
    expect(defaultTransitSource(["Japan"])).toBe("local");
    expect(defaultTransitSource([""])).toBe("local");
  });

  it("asks Fernbus with a country code when the trip knows one", () => {
    expect(coachQuery("Paris", "France")).toBe("Paris, FR");
    expect(coachQuery("New York", "United States")).toBe("New York, US");
    expect(coachQuery("Lyon", "")).toBe("Lyon");
  });
});
