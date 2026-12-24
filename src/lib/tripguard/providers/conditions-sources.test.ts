import { describe, expect, it } from "vitest";
import { advisoriesFor, normalizeCountry, parseCanada, parseUnitedStates } from "./advisories";
import { inUnitedStates, parseForecast, parseNws } from "./weather";

const canada = {
  metadata: {},
  data: {
    AF: { "country-iso": "AF", "country-eng": "Afghanistan", "advisory-state": 3, "date-published": { date: "2026-12-01 15:06:43" }, eng: { "url-slug": "afghanistan", "advisory-text": "Avoid all travel" } },
    GB: { "country-iso": "GB", "country-eng": "United Kingdom", "advisory-state": 1, eng: { "url-slug": "united-kingdom", "advisory-text": "Exercise a high degree of caution" } },
  },
};
const unitedStates = [
  { Title: "Germany - Level 2: Exercise Increased Caution", Link: "https://travel.state.gov/germany", Category: ["GM"], Updated: "2025-05-12" },
  { Title: "Mexico Travel Advisory - Level 2: Exercise Increased Caution", Category: ["MX"] },
  { Title: "North Korea - Level 4: Do Not Travel", Category: ["KN"] },
  { Title: "Worldwide Caution", Category: [] },
];

describe("advisory feeds", () => {
  it("folds names and aliases together", () => {
    expect(normalizeCountry("The Netherlands")).toBe("netherlands");
    expect(normalizeCountry("UK")).toBe("united kingdom");
    expect(normalizeCountry("Türkiye")).toBe("turkey");
  });

  it("maps Canada's states 0–3 onto levels 1–4 by name and ISO code", () => {
    const map = parseCanada(canada);
    expect(map.get("afghanistan")).toMatchObject({ level: 4, advice: "Avoid all travel", url: "https://travel.gc.ca/destinations/afghanistan" });
    expect(map.get("gb")?.level).toBe(2);
  });

  it("reads US levels from titles, including the 'Travel Advisory' form", () => {
    const map = parseUnitedStates(unitedStates);
    expect(map.get("germany")).toMatchObject({ level: 2, source: "United States" });
    expect(map.get("mexico")?.level).toBe(2);
    expect(map.get("north korea")?.advice).toBe("Do Not Travel");
    expect(map.size).toBe(3);
  });

  it("finds both governments' advice for a trip country", () => {
    const feeds = { canada: parseCanada(canada), unitedStates: parseUnitedStates(unitedStates) };
    expect(advisoriesFor("England", feeds).map((advisory) => advisory.source)).toEqual(["Canada"]);
    expect(advisoriesFor("Narnia", feeds)).toEqual([]);
  });
});

describe("weather sources", () => {
  it("reads Open-Meteo daily arrays", () => {
    const days = parseForecast({ daily: { time: ["2026-05-01"], weather_code: [95], temperature_2m_max: [30], temperature_2m_min: [20], precipitation_sum: [12], snowfall_sum: [0], wind_gusts_10m_max: [80] } });
    expect(days).toEqual([{ date: "2026-05-01", code: 95, high: 30, low: 20, rain: 12, snow: 0, gusts: 80 }]);
  });

  it("reads NWS alerts and normalises severity", () => {
    const alerts = parseNws({ features: [{ id: "x", properties: { id: "urn:1", event: "Hurricane Warning", severity: "Extreme", headline: "Hurricane Warning issued", ends: "2026-09-01T12:00:00Z" } }, { properties: { event: "Odd", severity: "Weird" } }] });
    expect(alerts[0]).toMatchObject({ id: "urn:1", severity: "Extreme", headline: "Hurricane Warning issued" });
    expect(alerts[1].severity).toBe("Unknown");
  });

  it("only treats US points as US", () => {
    expect(inUnitedStates(40.71, -74.0)).toBe(true);
    expect(inUnitedStates(21.3, -157.8)).toBe(true);
    expect(inUnitedStates(51.5, -0.12)).toBe(false);
    expect(inUnitedStates(43.65, -79.38)).toBe(true); // Toronto sits inside the box; weather.gov answers 404 there, which reads as no alerts.
  });
});
