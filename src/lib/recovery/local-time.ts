import { Temporal } from "@js-temporal/polyfill";
import { findAirports } from "airport-data-js/lite";

/** An instant as the wall-clock date and time at an airport, which is how journeys are stored. */
export async function airportLocal(iso: string, iata: string): Promise<{ date: string; time: string } | null> {
  const code = iata.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(code) || Number.isNaN(Date.parse(iso))) return null;
  const airports = await findAirports({ iata: code });
  const zone = airports[0]?.time;
  if (!zone) return null;
  const local = Temporal.Instant.from(new Date(iso).toISOString()).toZonedDateTimeISO(zone);
  return { date: local.toPlainDate().toString(), time: `${String(local.hour).padStart(2, "0")}:${String(local.minute).padStart(2, "0")}` };
}
