import { Temporal } from "@js-temporal/polyfill";
import { findAirports } from "airport-data-js/lite";
import type { Flight } from "@/lib/types";

async function airportInstant(code: string, date: string, time: string) {
  const iata = code.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(iata)) return null;
  const airports = await findAirports({ iata });
  const zone = airports[0]?.time;
  if (!zone || airports.some((airport) => airport.time !== zone)) return null;
  return Temporal.PlainDateTime.from(`${date}T${time}`)
    .toZonedDateTime(zone, { disambiguation: "reject" })
    .toInstant();
}

export async function journeyInstants(journey: Flight) {
  // Ground journey endpoints are free text and do not identify a time zone.
  if (journey.mode === "train" || journey.mode === "bus") return null;

  try {
    const [departure, arrival] = await Promise.all([
      airportInstant(journey.departureAirport, journey.plannedDate, journey.departureTime),
      airportInstant(journey.arrivalAirport, journey.arrivalDate, journey.arrivalTime),
    ]);
    return departure && arrival && Temporal.Instant.compare(departure, arrival) < 0 ? { departure, arrival } : null;
  } catch (error) {
    // Ambiguous times, skipped clock times, and invalid saved values need a reminder.
    if (error instanceof RangeError) return null;
    throw error;
  }
}
