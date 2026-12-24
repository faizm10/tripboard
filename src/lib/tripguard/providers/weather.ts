import { z } from "zod";
import { envValue } from "@/lib/env";

export type ForecastDay = { date: string; code: number | null; high: number | null; low: number | null; rain: number | null; snow: number | null; gusts: number | null };
export type OfficialAlert = { id: string; event: string; severity: "Extreme" | "Severe" | "Moderate" | "Minor" | "Unknown"; headline: string; ends: string | null; source: string };

const dailySchema = z.object({
  daily: z.object({
    time: z.array(z.string()),
    weather_code: z.array(z.number().nullable()).optional(),
    temperature_2m_max: z.array(z.number().nullable()).optional(),
    temperature_2m_min: z.array(z.number().nullable()).optional(),
    precipitation_sum: z.array(z.number().nullable()).optional(),
    snowfall_sum: z.array(z.number().nullable()).optional(),
    wind_gusts_10m_max: z.array(z.number().nullable()).optional(),
  }),
});

export function parseForecast(body: unknown): ForecastDay[] {
  const { daily } = dailySchema.parse(body);
  return daily.time.map((date, index) => ({
    date,
    code: daily.weather_code?.[index] ?? null,
    high: daily.temperature_2m_max?.[index] ?? null,
    low: daily.temperature_2m_min?.[index] ?? null,
    rain: daily.precipitation_sum?.[index] ?? null,
    snow: daily.snowfall_sum?.[index] ?? null,
    gusts: daily.wind_gusts_10m_max?.[index] ?? null,
  }));
}

/** Daily forecast from Open-Meteo. With OPEN_METEO_API_KEY it uses the commercial endpoint. */
export async function forecastDays(latitude: number, longitude: number, from: string, to: string): Promise<ForecastDay[]> {
  const key = envValue("OPEN_METEO_API_KEY");
  const params = new URLSearchParams({
    latitude: latitude.toFixed(3), longitude: longitude.toFixed(3), timezone: "auto", start_date: from, end_date: to,
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,snowfall_sum,wind_gusts_10m_max",
  });
  if (key) params.set("apikey", key);
  const response = await fetch(`https://${key ? "customer-api" : "api"}.open-meteo.com/v1/forecast?${params}`, { cache: "no-store", signal: AbortSignal.timeout(12_000) });
  if (!response.ok) throw new Error(`Open-Meteo answered ${response.status}`);
  return parseForecast(await response.json());
}

const nwsSchema = z.object({
  features: z.array(z.object({
    id: z.string().optional(),
    properties: z.object({ id: z.string().optional(), event: z.string(), severity: z.string(), headline: z.string().nullish(), ends: z.string().nullish(), expires: z.string().nullish() }).passthrough(),
  })).catch([]),
});

export function parseNws(body: unknown): OfficialAlert[] {
  return nwsSchema.parse(body).features.map((feature) => {
    const severity = ["Extreme", "Severe", "Moderate", "Minor"].includes(feature.properties.severity) ? feature.properties.severity as OfficialAlert["severity"] : "Unknown";
    return { id: feature.properties.id ?? feature.id ?? feature.properties.event, event: feature.properties.event, severity, headline: feature.properties.headline ?? feature.properties.event, ends: feature.properties.ends ?? feature.properties.expires ?? null, source: "US National Weather Service" };
  });
}

/** Official active alerts for a US point from the National Weather Service. Elsewhere there are none to fetch. */
export async function nwsAlerts(latitude: number, longitude: number): Promise<OfficialAlert[]> {
  const response = await fetch(`https://api.weather.gov/alerts/active?point=${latitude.toFixed(4)},${longitude.toFixed(4)}`, {
    headers: { Accept: "application/geo+json", "User-Agent": envValue("NWS_USER_AGENT") ?? "TripboardTripGuard/1.0" },
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  });
  if (response.status === 404 || response.status === 400) return [];
  if (!response.ok) throw new Error(`weather.gov answered ${response.status}`);
  return parseNws(await response.json());
}

/** A rough box around the US (incl. Alaska and Hawaii) so other points never call weather.gov. */
export function inUnitedStates(latitude: number, longitude: number) {
  const contiguous = latitude > 24 && latitude < 50 && longitude > -125 && longitude < -66;
  const alaska = latitude > 51 && latitude < 72 && longitude > -170 && longitude < -129;
  const hawaii = latitude > 18 && latitude < 23 && longitude > -161 && longitude < -154;
  return contiguous || alaska || hawaii;
}
