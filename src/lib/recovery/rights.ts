import { findAirports } from "airport-data-js/lite";

/**
 * Plain-language passenger rights for a disrupted flight under the rules Tripboard's travellers meet most:
 * EU261, UK261, Canada's APPR and US DOT refund rules. A guide, not legal advice: amounts and exceptions
 * change, so every note links to the official page.
 */
export type RightsNote = { regime: "EU261" | "UK261" | "APPR" | "US DOT"; applies: "yes" | "if-eu-airline" | "if-uk-or-eu-airline"; headline: string; points: string[]; url: string };

export type AirportInfo = { iata: string; country: string; latitude: number; longitude: number };

export type RightsInput = { kind: string; delayMinutes?: number | null; from: AirportInfo; to: AirportInfo };

/** EU member states plus Iceland, Norway, Liechtenstein and Switzerland, where EU261 applies. */
const EU261_COUNTRIES = new Set(["AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE", "IS", "NO", "LI", "CH"]);

/** Great-circle distance in km, which is how EU261 and UK261 bands are measured. */
export function distanceKm(from: AirportInfo, to: AirportInfo) {
  const rad = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = rad(to.latitude - from.latitude);
  const dLon = rad(to.longitude - from.longitude);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(from.latitude)) * Math.cos(rad(to.latitude)) * Math.sin(dLon / 2) ** 2;
  return Math.round(6371 * 2 * Math.asin(Math.sqrt(a)));
}

function europeanBand(km: number, withinRegion: boolean): 0 | 1 | 2 {
  if (km <= 1500) return 0;
  if (km <= 3500 || withinRegion) return 1;
  return 2;
}

const EU_AMOUNTS = ["€250", "€400", "€600"];
const UK_AMOUNTS = ["£220", "£350", "£520"];
const CARE_HOURS = [2, 3, 4];

function europeanNote(regime: "EU261" | "UK261", input: RightsInput, applies: RightsNote["applies"], withinRegion: boolean): RightsNote {
  const km = distanceKm(input.from, input.to);
  const band = europeanBand(km, withinRegion);
  const amount = (regime === "EU261" ? EU_AMOUNTS : UK_AMOUNTS)[band];
  const cancelled = input.kind === "cancelled";
  const points = [
    cancelled
      ? `Choose a refund, or rebooking on the next available flight (the airline pays), even on another airline.`
      : `If the delay reaches 5 hours you can drop the trip and get a refund.`,
    `Once you've waited ${CARE_HOURS[band]} hours or more, the airline must give you meals and drinks, and a hotel and transfers if you're stuck overnight. Keep receipts if they don't.`,
    `Compensation of ${amount} per person for this ${km.toLocaleString("en")} km flight if you ${cancelled ? "were told less than 14 days before" : "arrive 3 hours or more late"}, unless it was caused by extraordinary circumstances such as bad weather, air traffic control or security.`,
  ];
  const condition = applies === "if-eu-airline" ? " if the airline is based in the EU" : applies === "if-uk-or-eu-airline" ? " if the airline is based in the UK or EU" : "";
  return {
    regime,
    applies,
    headline: `${regime === "EU261" ? "EU" : "UK"} rules cover this flight${condition}.`,
    points,
    url: regime === "EU261" ? "https://europa.eu/youreurope/citizens/travel/passenger-rights/air/index_en.htm" : "https://www.caa.co.uk/passengers-and-public/resolving-travel-problems/delays-and-cancellations/",
  };
}

export function passengerRights(input: RightsInput): RightsNote[] {
  if (!["cancelled", "delay", "diverted", "connection_risk"].includes(input.kind)) return [];
  const from = input.from.country.toUpperCase();
  const to = input.to.country.toUpperCase();
  const notes: RightsNote[] = [];

  if (EU261_COUNTRIES.has(from)) notes.push(europeanNote("EU261", input, "yes", EU261_COUNTRIES.has(to)));
  else if (EU261_COUNTRIES.has(to) && from !== "GB") notes.push(europeanNote("EU261", input, "if-eu-airline", false));

  if (from === "GB") notes.push(europeanNote("UK261", input, "yes", to === "GB"));
  else if (to === "GB") notes.push(europeanNote("UK261", input, "if-uk-or-eu-airline", false));

  if (from === "CA" || to === "CA") {
    notes.push({
      regime: "APPR",
      applies: "yes",
      headline: "Canada's Air Passenger Protection Regulations cover this flight.",
      points: [
        "After a 2-hour wait the airline must give you food and drink and a way to communicate, and a hotel if you're kept overnight.",
        `After a cancellation or a delay of 3 hours or more, the airline must rebook you, or refund you if the new flight doesn't work for you.`,
        "If the cause was within the airline's control and not needed for safety, large airlines owe CA$400 for arriving 3–6 hours late, CA$700 for 6–9 hours and CA$1,000 for 9 hours or more (smaller airlines CA$125, CA$250 and CA$500). Claim from the airline within a year.",
      ],
      url: "https://rppa-appr.ca/eng",
    });
  }

  if (from === "US" || to === "US") {
    const international = from !== to;
    notes.push({
      regime: "US DOT",
      applies: "yes",
      headline: "US Department of Transportation refund rules cover this flight.",
      points: [
        `If the flight is cancelled, or departs or arrives ${international ? "6" : "3"} hours or more off schedule, and you decide not to travel or turn down the alternative offered, you're owed a cash refund automatically, including bag and seat fees.`,
        "There's no federal cash compensation for delays, but many US airlines promise meals or hotel vouchers when the delay is their fault. See flightrights.gov for each airline's commitments.",
      ],
      url: "https://www.transportation.gov/airconsumer/refunds",
    });
  }
  return notes;
}

async function airport(iata: string): Promise<AirportInfo | null> {
  const code = iata.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) return null;
  const [found] = await findAirports({ iata: code });
  return found ? { iata: code, country: found.country_code, latitude: found.latitude, longitude: found.longitude } : null;
}

/** Rights for a journey between two airports, or none when either airport isn't known. */
export async function rightsForJourney({ kind, delayMinutes, departureAirport, arrivalAirport }: { kind: string; delayMinutes?: number | null; departureAirport: string; arrivalAirport: string }) {
  const [from, to] = await Promise.all([airport(departureAirport), airport(arrivalAirport)]);
  return from && to ? passengerRights({ kind, delayMinutes, from, to }) : [];
}
