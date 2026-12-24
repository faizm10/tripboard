import { z } from "zod";

/** One government's advice for one country, on a shared 1–4 scale (4 = do not travel). */
export type Advisory = { source: "Canada" | "United States"; country: string; level: 1 | 2 | 3 | 4; advice: string; url: string; updated: string };

const ALIASES: Record<string, string> = {
  uk: "united kingdom", "great britain": "united kingdom", britain: "united kingdom", england: "united kingdom", scotland: "united kingdom", wales: "united kingdom", "northern ireland": "united kingdom",
  usa: "united states", us: "united states", "united states of america": "united states", america: "united states",
  korea: "south korea", "republic of korea": "south korea", "korea, south": "south korea", "korea (south)": "south korea",
  "czech republic": "czechia", holland: "netherlands", "the netherlands": "netherlands", uae: "united arab emirates",
  turkiye: "turkey", "türkiye": "turkey", burma: "myanmar", "ivory coast": "cote d'ivoire", "côte d'ivoire": "cote d'ivoire",
  "hong kong sar": "hong kong", "macau sar": "macau", macao: "macau", "viet nam": "vietnam", "the bahamas": "bahamas",
  "mainland china": "china", "people's republic of china": "china",
};

/** A comparable country key: lowercase, accents and "the" dropped, common aliases folded. */
export function normalizeCountry(name: string) {
  const plain = name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim().replace(/^the /, "");
  return ALIASES[plain] ?? plain;
}

const caSchema = z.object({
  data: z.record(z.string(), z.object({
    "country-iso": z.string(),
    "country-eng": z.string(),
    "advisory-state": z.number().int().min(0).max(3),
    "date-published": z.object({ date: z.string() }).partial().optional(),
    eng: z.object({ "url-slug": z.string().optional(), "advisory-text": z.string().optional() }).partial().optional(),
  }).passthrough()),
});

/** Canada's feed, keyed by country name and ISO code. States 0–3 map to levels 1–4. */
export function parseCanada(body: unknown) {
  const map = new Map<string, Advisory>();
  for (const entry of Object.values(caSchema.parse(body).data)) {
    const advisory: Advisory = {
      source: "Canada",
      country: entry["country-eng"],
      level: (entry["advisory-state"] + 1) as Advisory["level"],
      advice: entry.eng?.["advisory-text"] ?? "",
      url: `https://travel.gc.ca/destinations/${entry.eng?.["url-slug"] ?? ""}`,
      updated: entry["date-published"]?.date ?? "",
    };
    map.set(normalizeCountry(entry["country-eng"]), advisory);
    map.set(entry["country-iso"].toLowerCase(), advisory);
  }
  return map;
}

const usSchema = z.array(z.object({ Title: z.string(), Link: z.string().optional(), Updated: z.string().optional() }).passthrough());

/** The US feed. Its codes are FIPS, not ISO, so it is keyed by the country name in each title. */
export function parseUnitedStates(body: unknown) {
  const map = new Map<string, Advisory>();
  for (const entry of usSchema.parse(body)) {
    const match = /^(.*?)(?: Travel Advisory)?\s+-\s+Level\s+([1-4]):\s*(.+)$/i.exec(entry.Title.trim());
    if (!match) continue;
    const country = match[1].trim();
    map.set(normalizeCountry(country), { source: "United States", country, level: Number(match[2]) as Advisory["level"], advice: match[3].trim(), url: entry.Link ?? "https://travel.state.gov/", updated: entry.Updated ?? "" });
  }
  return map;
}

export type AdvisoryFeeds = { canada: Map<string, Advisory>; unitedStates: Map<string, Advisory> };

async function getJson(url: string) {
  const response = await fetch(url, { headers: { Accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`${new URL(url).host} answered ${response.status}`);
  return response.json() as Promise<unknown>;
}

/** Both governments' advisories. Either feed failing leaves the other usable. */
export async function fetchAdvisoryFeeds(): Promise<AdvisoryFeeds> {
  const [canada, unitedStates] = await Promise.allSettled([
    getJson("https://data.international.gc.ca/travel-voyage/index-alpha-eng.json").then(parseCanada),
    getJson("https://cadataapi.state.gov/api/TravelAdvisories").then(parseUnitedStates),
  ]);
  if (canada.status === "rejected" && unitedStates.status === "rejected") throw new Error("Neither advisory feed answered.");
  return { canada: canada.status === "fulfilled" ? canada.value : new Map(), unitedStates: unitedStates.status === "fulfilled" ? unitedStates.value : new Map() };
}

export function advisoriesFor(country: string, feeds: AdvisoryFeeds) {
  const key = normalizeCountry(country);
  return [feeds.canada.get(key), feeds.unitedStates.get(key)].filter((advisory): advisory is Advisory => Boolean(advisory));
}
