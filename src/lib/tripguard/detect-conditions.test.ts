import { describe, expect, it } from "vitest";
import { forecastWindow, countryKey } from "./conditions";
import { detectAdvisory, detectWeather, weatherRules } from "./detect-conditions";

const calm = { date: "2026-05-01", code: 1, high: 22, low: 12, rain: 0, snow: 0, gusts: 20 };

describe("weatherRules", () => {
  it("is quiet on a normal day", () => {
    expect(weatherRules(calm)).toEqual([]);
  });

  it("escalates with the numbers", () => {
    expect(weatherRules({ ...calm, gusts: 75 })[0]).toMatchObject({ id: "wind", severity: "warning" });
    expect(weatherRules({ ...calm, gusts: 110 })[0]).toMatchObject({ id: "wind", severity: "critical" });
    expect(weatherRules({ ...calm, code: 99 })[0].title).toBe("Thunderstorms with hail");
    expect(weatherRules({ ...calm, high: 44 })[0]).toMatchObject({ id: "heat", severity: "critical" });
  });
});

describe("detectWeather", () => {
  it("names the city and day and keeps a stable fingerprint", () => {
    const [issue] = detectWeather({ cityId: "c1", cityName: "Lisbon", days: [{ ...calm, rain: 60 }] });
    expect(issue).toMatchObject({ kind: "weather", subjectKey: "city:c1", fingerprint: "city:c1:2026-05-01:rain:warning", title: "60 mm of rain in Lisbon on Friday, May 1" });
  });

  it("adds official severe alerts and ignores minor ones", () => {
    const issues = detectWeather({ cityId: "c1", cityName: "Miami", days: [], alerts: [
      { id: "a1", event: "Hurricane Warning", severity: "Extreme", headline: "Hurricane Warning issued", ends: null, source: "US National Weather Service" },
      { id: "a2", event: "Beach Hazards Statement", severity: "Minor", headline: "", ends: null, source: "US National Weather Service" },
    ] });
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ severity: "critical", fingerprint: "city:c1:alert:a1" });
  });
});

describe("detectAdvisory", () => {
  it("warns from level 3 and is critical at level 4", () => {
    const advisories = [
      { source: "Canada" as const, country: "Mali", level: 4 as const, advice: "Avoid all travel", url: "https://travel.gc.ca/destinations/mali", updated: "" },
      { source: "United States" as const, country: "Mali", level: 2 as const, advice: "Exercise Increased Caution", url: "", updated: "" },
    ];
    expect(detectAdvisory({ countryKey: "mali", country: "Mali", advisories })).toMatchObject([{ severity: "critical", fingerprint: "country:mali:Canada:4", title: "Canada advises: Avoid all travel for Mali" }]);
  });
});

describe("forecastWindow", () => {
  const now = new Date("2026-05-01T10:00:00Z");
  it("clips a stay to today through a week out", () => {
    expect(forecastWindow("2026-04-28", "2026-05-03", now)).toEqual({ from: "2026-05-01", to: "2026-05-03" });
    expect(forecastWindow("2026-05-05", "2026-05-20", now)).toEqual({ from: "2026-05-05", to: "2026-05-08" });
  });

  it("is empty for stays outside the week", () => {
    expect(forecastWindow("2026-05-12", "2026-05-15", now)).toBeNull();
    expect(forecastWindow("2026-04-20", "2026-04-25", now)).toBeNull();
  });

  it("makes URL-safe country keys", () => {
    expect(countryKey("Côte d'Ivoire")).toBe("cote-d-ivoire");
  });
});
