import { envValue } from "@/lib/env";

/** A provider-neutral snapshot of one flight on one day. Times are ISO-8601 instants (UTC). */
export type FlightStatus = {
  ident: string;
  date: string;
  status: "scheduled" | "delayed" | "departed" | "landed" | "cancelled" | "diverted" | "unknown";
  origin?: string;
  destination?: string;
  diversionAirport?: string;
  scheduledDeparture?: string;
  estimatedDeparture?: string;
  actualDeparture?: string;
  scheduledArrival?: string;
  estimatedArrival?: string;
  actualArrival?: string;
  departureGate?: string;
  departureTerminal?: string;
  arrivalGate?: string;
  source: string;
  fetchedAt: string;
};

/** A scheduled departure on a route, for recovery options. No fares: providers don't sell tickets. */
export type ScheduledFlight = { ident: string; origin: string; destination: string; departure: string; arrival?: string; source: string };

export type FlightQuery = { ident: string; date: string; origin?: string };

export interface FlightStatusProvider {
  name: string;
  status(query: FlightQuery, signal?: AbortSignal): Promise<FlightStatus | null>;
  departures?(route: { origin: string; destination: string; after: string; before: string }, signal?: AbortSignal): Promise<ScheduledFlight[]>;
}

export class ProviderError extends Error {
  constructor(message: string, readonly status: number, readonly retryable: boolean) {
    super(message);
    this.name = "ProviderError";
  }
}

/** Shared fetch with a timeout and an error that says whether trying again could help. */
export async function providerFetch(url: string, init: RequestInit & { provider: string; signal?: AbortSignal }) {
  const timeout = AbortSignal.timeout(12_000);
  const response = await fetch(url, { ...init, cache: "no-store", signal: init.signal ? AbortSignal.any([init.signal, timeout]) : timeout });
  if (response.status === 404) return null;
  if (!response.ok) {
    const retryable = response.status === 429 || response.status >= 500;
    throw new ProviderError(`${init.provider} answered ${response.status}`, response.status, retryable);
  }
  return response.json() as Promise<unknown>;
}

/** Latest of the known times, for "when will it actually leave". */
export function bestDeparture(status: FlightStatus) {
  return status.actualDeparture ?? status.estimatedDeparture ?? status.scheduledDeparture;
}

export function bestArrival(status: FlightStatus) {
  return status.actualArrival ?? status.estimatedArrival ?? status.scheduledArrival;
}

export function minutesBetween(fromIso?: string, toIso?: string) {
  if (!fromIso || !toIso) return null;
  return Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 60_000);
}

/** Which provider is configured: FLIGHT_STATUS_PROVIDER picks one when both keys are present. */
export async function flightStatusProvider(): Promise<FlightStatusProvider | null> {
  const preferred = envValue("FLIGHT_STATUS_PROVIDER");
  const flightaware = envValue("FLIGHTAWARE_API_KEY");
  const aerodatabox = envValue("AERODATABOX_API_KEY");
  if (flightaware && (preferred !== "aerodatabox" || !aerodatabox)) {
    const { flightAwareProvider } = await import("./flightaware");
    return flightAwareProvider(flightaware);
  }
  if (aerodatabox) {
    const { aeroDataBoxProvider } = await import("./aerodatabox");
    return aeroDataBoxProvider(aerodatabox, envValue("AERODATABOX_HOST") ?? "aerodatabox.p.rapidapi.com");
  }
  return null;
}
