import { z } from "zod";
import { providerFetch, type FlightStatus, type FlightStatusProvider, type ScheduledFlight } from "./flight-status";

const BASE = "https://aeroapi.flightaware.com/aeroapi";

const iso = z.string().nullish().transform((value) => value ?? undefined);
const airport = z.object({ code_iata: z.string().nullish() }).nullish();
const flightSchema = z.object({
  ident_iata: z.string().nullish(),
  ident: z.string().nullish(),
  status: z.string().nullish(),
  cancelled: z.boolean().nullish(),
  diverted: z.boolean().nullish(),
  origin: airport,
  destination: airport,
  scheduled_out: iso,
  estimated_out: iso,
  actual_out: iso,
  scheduled_in: iso,
  estimated_in: iso,
  actual_in: iso,
  gate_origin: z.string().nullish(),
  terminal_origin: z.string().nullish(),
  gate_destination: z.string().nullish(),
});
const flightsSchema = z.object({ flights: z.array(flightSchema).catch([]) });
const schedulesSchema = z.object({
  scheduled: z.array(z.object({ ident_iata: z.string().nullish(), ident: z.string().nullish(), origin_iata: z.string().nullish(), destination_iata: z.string().nullish(), scheduled_out: z.string(), scheduled_in: z.string().nullish() })).catch([]),
});

type AeroFlight = z.infer<typeof flightSchema>;

/** Reads AeroAPI's flags and free-text status into Tripboard's status set. */
export function flightAwareStatus(flight: AeroFlight): FlightStatus["status"] {
  if (flight.cancelled) return "cancelled";
  if (flight.diverted) return "diverted";
  if (flight.actual_in) return "landed";
  if (flight.actual_out) return "departed";
  const departureDelay = flight.estimated_out && flight.scheduled_out ? Date.parse(flight.estimated_out) - Date.parse(flight.scheduled_out) : 0;
  if (departureDelay >= 15 * 60_000 || /delay/i.test(flight.status ?? "")) return "delayed";
  return flight.scheduled_out ? "scheduled" : "unknown";
}

export function toFlightStatus(flight: AeroFlight, ident: string, date: string, fetchedAt = new Date().toISOString()): FlightStatus {
  const status = flightAwareStatus(flight);
  return {
    ident,
    date,
    status,
    origin: flight.origin?.code_iata ?? undefined,
    destination: flight.destination?.code_iata ?? undefined,
    diversionAirport: status === "diverted" ? flight.destination?.code_iata ?? undefined : undefined,
    scheduledDeparture: flight.scheduled_out,
    estimatedDeparture: flight.estimated_out,
    actualDeparture: flight.actual_out,
    scheduledArrival: flight.scheduled_in,
    estimatedArrival: flight.estimated_in,
    actualArrival: flight.actual_in,
    departureGate: flight.gate_origin ?? undefined,
    departureTerminal: flight.terminal_origin ?? undefined,
    arrivalGate: flight.gate_destination ?? undefined,
    source: "FlightAware",
    fetchedAt,
  };
}

/** The window of instants that covers a local calendar day anywhere on Earth. */
function dayWindow(date: string) {
  const start = new Date(`${date}T00:00:00Z`);
  return { start: new Date(start.getTime() - 14 * 3_600_000).toISOString(), end: new Date(start.getTime() + 38 * 3_600_000).toISOString() };
}

export function flightAwareProvider(apiKey: string): FlightStatusProvider {
  const headers = { "x-apikey": apiKey, Accept: "application/json" };
  return {
    name: "FlightAware",
    async status({ ident, date, origin }, signal) {
      const { start, end } = dayWindow(date);
      const params = new URLSearchParams({ ident_type: "designator", start, end });
      const body = await providerFetch(`${BASE}/flights/${encodeURIComponent(ident)}?${params}`, { headers, provider: "FlightAware", signal });
      if (!body) return null;
      const flights = flightsSchema.parse(body).flights.filter((flight) => !origin || flight.origin?.code_iata === origin);
      // Several flights can share a number across a day boundary: take the one scheduled closest to the local date.
      const target = Date.parse(`${date}T12:00:00Z`);
      const best = flights.sort((a, b) => Math.abs(Date.parse(a.scheduled_out ?? "") - target) - Math.abs(Date.parse(b.scheduled_out ?? "") - target))[0];
      return best ? toFlightStatus(best, ident, date) : null;
    },
    async departures({ origin, destination, after, before }, signal) {
      const params = new URLSearchParams({ origin, destination, max_pages: "1" });
      const body = await providerFetch(`${BASE}/schedules/${encodeURIComponent(after)}/${encodeURIComponent(before)}?${params}`, { headers, provider: "FlightAware", signal });
      if (!body) return [];
      return schedulesSchema.parse(body).scheduled.flatMap((flight): ScheduledFlight[] => {
        const ident = flight.ident_iata ?? flight.ident;
        if (!ident) return [];
        return [{ ident, origin: flight.origin_iata ?? origin, destination: flight.destination_iata ?? destination, departure: flight.scheduled_out, arrival: flight.scheduled_in ?? undefined, source: "FlightAware" }];
      });
    },
  };
}
