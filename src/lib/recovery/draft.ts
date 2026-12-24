import { eq } from "drizzle-orm";
import type { getDatabase } from "@/lib/db";
import { recoveryPlans, tripFlights, tripHotels, tripguardMonitors, trips } from "@/lib/db/schema";
import type { Flight, HotelStay } from "@/lib/types";
import type { FlightMonitorState, NewIncident } from "@/lib/tripguard/check";
import { bestArrival, type FlightStatusProvider } from "@/lib/tripguard/providers/flight-status";
import { airportLocal } from "./local-time";
import { draftRecoveryOptions, needsRecovery, type LocalDeparture } from "./options";

type Database = NonNullable<ReturnType<typeof getDatabase>>;
const HOUR = 3_600_000;

/** Later departures on a journey's route with airport-local times, from `after` to a day later. */
async function laterDepartures(provider: FlightStatusProvider | null, journey: Flight, after: Date): Promise<LocalDeparture[]> {
  if (!provider?.departures) return [];
  const flights = await provider.departures({ origin: journey.departureAirport.trim().toUpperCase(), destination: journey.arrivalAirport.trim().toUpperCase(), after: after.toISOString(), before: new Date(after.getTime() + 24 * HOUR).toISOString() }).catch((error: unknown) => {
    console.warn("Couldn't list later departures", error);
    return [];
  });
  const local = await Promise.all(flights.sort((left, right) => left.departure.localeCompare(right.departure)).slice(0, 8).map(async (flight) => {
    const [departure, arrival] = await Promise.all([airportLocal(flight.departure, flight.origin), flight.arrival ? airportLocal(flight.arrival, flight.destination) : null]);
    if (!departure || !arrival) return null;
    return { ...flight, local: { plannedDate: departure.date, departureTime: departure.time, arrivalDate: arrival.date, arrivalTime: arrival.time } };
  }));
  return local.filter((flight): flight is LocalDeparture => Boolean(flight));
}

/**
 * Drafts and stores options for a disruption. For a connection at risk the journey to replace is the
 * onward one; otherwise it's the disrupted journey itself. One plan per incident.
 */
export async function draftRecoveryPlan(db: Database, provider: FlightStatusProvider | null, incident: NewIncident) {
  if (!needsRecovery(incident.detected.kind, incident.detected.severity)) return null;
  const rows = await db.select().from(tripFlights).where(eq(tripFlights.tripId, incident.tripId));
  const flights: Flight[] = rows.map((row) => ({ ...row, mode: row.mode === "train" || row.mode === "bus" ? row.mode : "flight", plannedDate: String(row.plannedDate).slice(0, 10), arrivalDate: String(row.arrivalDate).slice(0, 10) }));
  const disruptedId = incident.detected.subjectKey.replace(/^journey:/, "");
  const nextId = typeof incident.detected.impact.nextRefId === "string" ? incident.detected.impact.nextRefId : null;
  const target = flights.find((flight) => flight.id === (incident.detected.kind === "connection_risk" && nextId ? nextId : disruptedId));
  if (!target) return null;

  const [monitor] = await db.select({ lastState: tripguardMonitors.lastState }).from(tripguardMonitors).where(eq(tripguardMonitors.subjectKey, `journey:${disruptedId}`)).limit(1);
  const status = (monitor?.lastState as FlightMonitorState | null)?.status;
  const arrival = status ? bestArrival(status) : undefined;
  const after = incident.detected.kind === "connection_risk"
    ? new Date((Date.parse(arrival ?? "") || Date.now()) + HOUR)
    : new Date(Math.max(Date.now(), Date.parse(status?.scheduledDeparture ?? "") || Date.now()) + 30 * 60_000);

  const hotelRows = await db.select({ id: tripHotels.id, name: tripHotels.name, startDate: tripHotels.startDate, endDate: tripHotels.endDate, status: tripHotels.status }).from(tripHotels).where(eq(tripHotels.tripId, incident.tripId));
  const hotels = hotelRows.map((row) => ({ ...row, startDate: String(row.startDate).slice(0, 10), endDate: String(row.endDate).slice(0, 10) })) as unknown as HotelStay[];
  const draft = draftRecoveryOptions({ kind: incident.detected.kind, journey: target, flights, hotels, departures: await laterDepartures(provider, target, after) });
  const [trip] = await db.select({ revision: trips.revision }).from(trips).where(eq(trips.id, incident.tripId)).limit(1);
  const [plan] = await db
    .insert(recoveryPlans)
    .values({ incidentId: incident.id, tripId: incident.tripId, summary: draft.summary, options: draft.options, baseRevision: trip?.revision ?? 0 })
    .onConflictDoNothing()
    .returning({ id: recoveryPlans.id });
  return plan ? { id: plan.id, ...draft } : null;
}
