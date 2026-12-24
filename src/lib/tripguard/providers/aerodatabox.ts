import { z } from "zod";
import { providerFetch, type FlightStatus, type FlightStatusProvider, type ScheduledFlight } from "./flight-status";

/** AeroDataBox writes UTC times as "2026-05-01 17:05Z"; this makes them ISO-8601. */
export function adbTime(value?: { utc?: string | null } | null) {
  const utc = value?.utc?.trim();
  if (!utc) return undefined;
  const normalized = utc.replace(" ", "T").replace(/Z?$/, "Z");
  return Number.isNaN(Date.parse(normalized)) ? undefined : new Date(normalized).toISOString();
}

const time = z.object({ utc: z.string().nullish() }).nullish();
const end = z.object({
  airport: z.object({ iata: z.string().nullish() }).nullish(),
  scheduledTime: time,
  revisedTime: time,
  predictedTime: time,
  runwayTime: time,
  terminal: z.string().nullish(),
  gate: z.string().nullish(),
}).nullish();
const flightSchema = z.object({ number: z.string().nullish(), status: z.string().nullish(), departure: end, arrival: end });

type AdbFlight = z.infer<typeof flightSchema>;

export function aeroDataBoxStatus(flight: AdbFlight): FlightStatus["status"] {
  const status = (flight.status ?? "").toLowerCase();
  if (status.startsWith("canceled") || status.startsWith("cancelled")) return "cancelled";
  if (status === "diverted") return "diverted";
  if (status === "landed" || status === "arrived") return "landed";
  if (status === "departed" || status === "enroute" || status === "approaching") return "departed";
  const scheduled = adbTime(flight.departure?.scheduledTime);
  const revised = adbTime(flight.departure?.revisedTime);
  if (status === "delayed" || (scheduled && revised && Date.parse(revised) - Date.parse(scheduled) >= 15 * 60_000)) return "delayed";
  return status ? "scheduled" : "unknown";
}

export function adbToFlightStatus(flight: AdbFlight, ident: string, date: string, fetchedAt = new Date().toISOString()): FlightStatus {
  const status = aeroDataBoxStatus(flight);
  return {
    ident,
    date,
    status,
    origin: flight.departure?.airport?.iata ?? undefined,
    destination: flight.arrival?.airport?.iata ?? undefined,
    scheduledDeparture: adbTime(flight.departure?.scheduledTime),
    estimatedDeparture: adbTime(flight.departure?.revisedTime),
    actualDeparture: status === "departed" || status === "landed" ? adbTime(flight.departure?.runwayTime) ?? adbTime(flight.departure?.revisedTime) : undefined,
    scheduledArrival: adbTime(flight.arrival?.scheduledTime),
    estimatedArrival: adbTime(flight.arrival?.revisedTime) ?? adbTime(flight.arrival?.predictedTime),
    actualArrival: status === "landed" ? adbTime(flight.arrival?.runwayTime) ?? adbTime(flight.arrival?.revisedTime) : undefined,
    departureGate: flight.departure?.gate ?? undefined,
    departureTerminal: flight.departure?.terminal ?? undefined,
    arrivalGate: flight.arrival?.gate ?? undefined,
    source: "AeroDataBox",
    fetchedAt,
  };
}

export function aeroDataBoxProvider(apiKey: string, host: string): FlightStatusProvider {
  const headers = { "X-RapidAPI-Key": apiKey, "X-RapidAPI-Host": host, Accept: "application/json" };
  const base = `https://${host}`;
  return {
    name: "AeroDataBox",
    async status({ ident, date, origin }, signal) {
      const body = await providerFetch(`${base}/flights/number/${encodeURIComponent(ident)}/${date}?withAircraftImage=false&withLocation=false`, { headers, provider: "AeroDataBox", signal });
      if (!body) return null;
      const flights = z.array(flightSchema).catch([]).parse(body).filter((flight) => !origin || flight.departure?.airport?.iata === origin);
      return flights[0] ? adbToFlightStatus(flights[0], ident, date) : null;
    },
    async departures({ origin, destination, after, before }, signal) {
      // The airport endpoint takes local times and a window of at most 12 hours.
      const from = after.slice(0, 16);
      const to = new Date(Math.min(Date.parse(before), Date.parse(after) + 12 * 3_600_000)).toISOString().slice(0, 16);
      const body = await providerFetch(`${base}/flights/airports/iata/${origin}/${from}/${to}?direction=Departure&withCancelled=false&withCodeshared=false`, { headers, provider: "AeroDataBox", signal });
      if (!body) return [];
      const departures = z.object({ departures: z.array(flightSchema).catch([]) }).catch({ departures: [] }).parse(body).departures;
      return departures.flatMap((flight): ScheduledFlight[] => {
        const departure = adbTime(flight.departure?.scheduledTime);
        if (!flight.number || !departure || flight.arrival?.airport?.iata !== destination) return [];
        return [{ ident: flight.number.replace(/\s+/g, ""), origin, destination, departure, arrival: adbTime(flight.arrival?.scheduledTime), source: "AeroDataBox" }];
      });
    },
  };
}
