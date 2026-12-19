import { countryCodeFromName } from "@/lib/country-flag";

export type TransitSource = "local" | "eu" | "us";

const EUROPE = new Set([
  "ad", "al", "at", "ba", "be", "bg", "by", "ch", "cy", "cz", "de", "dk", "ee", "es", "fi", "fr", "gb", "gr", "hr",
  "hu", "ie", "is", "it", "li", "lt", "lu", "lv", "mc", "md", "me", "mk", "mt", "nl", "no", "pl", "pt", "ro", "rs",
  "se", "si", "sk", "sm", "tr", "ua", "va", "xk",
]);
const NORTH_AMERICA = new Set(["us", "ca"]);

function normalizeCountry(value: string) {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]+/g, " ").trim();
}

function countryCode(value: string) {
  const trimmed = value.trim().toLowerCase();
  if (/^[a-z]{2}$/.test(trimmed)) return trimmed;
  const named = countryCodeFromName(value);
  if (named && (EUROPE.has(named) || NORTH_AMERICA.has(named))) return named;
  const wanted = normalizeCountry(value);
  if (!wanted) return named;
  const display = new Intl.DisplayNames(["en"], { type: "region" });
  const matches: string[] = [];
  for (let first = 65; first <= 90; first += 1) {
    for (let second = 65; second <= 90; second += 1) {
      const code = String.fromCharCode(first, second).toLowerCase();
      const label = display.of(code.toUpperCase());
      if (label && normalizeCountry(label) === wanted) matches.push(code);
    }
  }
  return matches.find((code) => EUROPE.has(code) || NORTH_AMERICA.has(code)) ?? named ?? matches[0] ?? null;
}

/** Europe or North America when every known country is in that network. Mixed or unknown trips stay on local transit. */
export function defaultTransitSource(countries: string[]): TransitSource {
  const codes = countries.map(countryCode).filter((code): code is string => Boolean(code));
  if (!codes.length) return "local";
  if (codes.every((code) => NORTH_AMERICA.has(code))) return "us";
  if (codes.every((code) => EUROPE.has(code))) return "eu";
  return "local";
}

/** "Paris, FR" so Fernbus can break ties. A bare name is used when the country is unknown. */
export function coachQuery(name: string, country: string) {
  const code = countryCode(country);
  return code ? `${name}, ${code.toUpperCase()}` : name;
}
