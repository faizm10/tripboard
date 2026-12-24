import { and, asc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import type { getDatabase } from "@/lib/db";
import { tripActivity, tripBookingDetails, tripFlights, tripguardIncidents, tripguardMonitors } from "@/lib/db/schema";
import { journeyInstants } from "@/lib/journey-time";
import { bumpTripRevision } from "@/lib/trip-revision";
import type { Flight } from "@/lib/types";
import { nextFlightCheck, retryAfterFailure } from "./cadence";
import { detectFlightIssues, SELF_RESOLVING, type ConnectionTarget, type Detected } from "./detect";
import { flightIdent } from "./flight-ident";
import type { FlightStatus, FlightStatusProvider } from "./providers/flight-status";

type Database = NonNullable<ReturnType<typeof getDatabase>>;

/** What a flight monitor remembers between checks. */
export type FlightMonitorState = { status?: FlightStatus; failures?: number };

export type NewIncident = { id: string; tripId: string; detected: Detected };

export type TickResult = { watched: number; checked: number; failed: number; created: NewIncident[]; resolved: number };

const DAY = 86_400_000;
const isoDay = (date: Date) => date.toISOString().slice(0, 10);
const journeyLabel = (journey: Flight) => [journey.airline, journey.flightNumber].filter(Boolean).join(" ").trim() || `${journey.departureAirport} → ${journey.arrivalAirport}`;

/** The journey someone takes next after this one, if it leaves within a day of landing. */
export function nextJourneyAfter(journeys: Flight[], current: Flight) {
  const key = (journey: Flight) => `${journey.plannedDate} ${journey.departureTime}`;
  const after = journeys
    .filter((journey) => journey.id !== current.id && key(journey) > key(current) && journey.plannedDate <= isoDay(new Date(Date.parse(`${current.arrivalDate}T00:00:00Z`) + DAY)))
    .sort((left, right) => key(left).localeCompare(key(right)));
  return after[0] ?? null;
}

/** Turns a journey into the shape the connection rule needs, with a real instant for its departure. */
export async function connectionTarget(journey: Flight | null): Promise<ConnectionTarget | null> {
  if (!journey) return null;
  const instants = await journeyInstants(journey);
  if (!instants) return null;
  return { refId: journey.id, label: journeyLabel(journey), departureAirport: journey.departureAirport.trim().toUpperCase(), departure: instants.departure.toString() };
}

/** Keeps one flight monitor per watched flight in the next two weeks, and drops ones people paused. */
export async function syncFlightMonitors(db: Database, now: Date) {
  const rows = await db
    .select({ id: tripFlights.id, tripId: tripFlights.tripId, arrivalDate: tripFlights.arrivalDate, monitored: tripBookingDetails.monitored })
    .from(tripFlights)
    .leftJoin(tripBookingDetails, and(eq(tripBookingDetails.kind, "journey"), eq(tripBookingDetails.refId, tripFlights.id)))
    .where(and(eq(tripFlights.mode, "flight"), gte(tripFlights.plannedDate, isoDay(new Date(now.getTime() - DAY))), lte(tripFlights.plannedDate, isoDay(new Date(now.getTime() + 14 * DAY)))));
  const watched = rows.filter((row) => row.monitored !== false);
  const paused = rows.filter((row) => row.monitored === false).map((row) => `journey:${row.id}`);
  if (watched.length) {
    await db
      .insert(tripguardMonitors)
      .values(watched.map((row) => ({ tripId: row.tripId, kind: "flight" as const, subjectKey: `journey:${row.id}`, nextCheckAt: now, activeUntil: new Date(Date.parse(`${String(row.arrivalDate).slice(0, 10)}T00:00:00Z`) + 2 * DAY) })))
      .onConflictDoNothing();
  }
  if (paused.length) await db.delete(tripguardMonitors).where(and(eq(tripguardMonitors.kind, "flight"), inArray(tripguardMonitors.subjectKey, paused)));
  return watched.length;
}

/** Stores new problems once (by fingerprint) and closes self-resolving ones the latest check no longer sees. */
export async function recordIncidents(db: Database, tripId: string, monitorId: string, subjectKey: string, detected: Detected[], now: Date) {
  const created: NewIncident[] = [];
  for (const issue of detected) {
    const [row] = await db
      .insert(tripguardIncidents)
      .values({ tripId, monitorId, kind: issue.kind, severity: issue.severity, fingerprint: issue.fingerprint, title: issue.title, detail: issue.detail, subjectKey: issue.subjectKey, impact: issue.impact, detectedAt: now })
      .onConflictDoNothing()
      .returning({ id: tripguardIncidents.id });
    if (row) created.push({ id: row.id, tripId, detected: issue });
  }
  const open = await db
    .select({ id: tripguardIncidents.id, kind: tripguardIncidents.kind, fingerprint: tripguardIncidents.fingerprint })
    .from(tripguardIncidents)
    .where(and(eq(tripguardIncidents.tripId, tripId), eq(tripguardIncidents.subjectKey, subjectKey), eq(tripguardIncidents.status, "open")));
  const current = new Set(detected.map((issue) => issue.fingerprint));
  const stale = open.filter((incident) => SELF_RESOLVING.includes(incident.kind as Detected["kind"]) && !current.has(incident.fingerprint)).map((incident) => incident.id);
  if (stale.length) await db.update(tripguardIncidents).set({ status: "resolved", resolvedAt: now }).where(inArray(tripguardIncidents.id, stale));
  return { created, resolved: stale.length };
}

/** Posts a line to the trip's activity and moves its revision so open workspaces refresh. */
export async function announce(db: Database, tripId: string, summary: string) {
  await bumpTripRevision(db, tripId);
  try {
    await db.insert(tripActivity).values({ tripId, actorId: "tripguard", actorName: "TripGuard", summary: summary.slice(0, 200) });
  } catch (error) {
    console.warn("Couldn't record TripGuard activity", error);
  }
}

/** Claims a due monitor so overlapping runs don't check it twice. */
export async function claim(db: Database, id: string, now: Date) {
  const [row] = await db
    .update(tripguardMonitors)
    .set({ nextCheckAt: new Date(now.getTime() + 10 * 60_000) })
    .where(and(eq(tripguardMonitors.id, id), lte(tripguardMonitors.nextCheckAt, now)))
    .returning({ id: tripguardMonitors.id });
  return Boolean(row);
}

/** Checks one flight: fetch status, run the rules, store what changed and when to look again. */
async function checkFlight(db: Database, provider: FlightStatusProvider, monitor: typeof tripguardMonitors.$inferSelect, now: Date) {
  const journeyId = monitor.subjectKey.replace(/^journey:/, "");
  const journeys = (await db.select().from(tripFlights).where(eq(tripFlights.tripId, monitor.tripId)).orderBy(asc(tripFlights.plannedDate), asc(tripFlights.departureTime)))
    .map((row): Flight => ({ ...row, mode: "flight", plannedDate: String(row.plannedDate).slice(0, 10), arrivalDate: String(row.arrivalDate).slice(0, 10) }));
  const journey = journeys.find((candidate) => candidate.id === journeyId);
  if (!journey) {
    await db.delete(tripguardMonitors).where(eq(tripguardMonitors.id, monitor.id));
    return { ok: true, created: [] as NewIncident[], resolved: 0 };
  }
  const previous = (monitor.lastState ?? {}) as FlightMonitorState;
  const ident = flightIdent(journey.airline, journey.flightNumber);
  if (!ident) {
    await db.update(tripguardMonitors).set({ lastCheckedAt: now, lastError: "Add the airline code to the flight number (for example AC 856) so TripGuard can follow it.", nextCheckAt: new Date(now.getTime() + DAY) }).where(eq(tripguardMonitors.id, monitor.id));
    return { ok: false, created: [], resolved: 0 };
  }
  try {
    const status = await provider.status({ ident, date: journey.plannedDate, origin: journey.departureAirport.trim().toUpperCase() || undefined });
    const instants = await journeyInstants(journey);
    if (!status) {
      const next = instants ? nextFlightCheck(new Date(instants.departure.epochMilliseconds), new Date(instants.arrival.epochMilliseconds), now) : null;
      await db.update(tripguardMonitors).set({ lastCheckedAt: now, lastError: `${provider.name} doesn't list ${ident} on ${journey.plannedDate} yet.`, nextCheckAt: next ?? new Date(now.getTime() + DAY) }).where(eq(tripguardMonitors.id, monitor.id));
      return { ok: true, created: [], resolved: 0 };
    }
    const detected = detectFlightIssues({ refId: journey.id, label: journeyLabel(journey), status, previous: previous.status, next: await connectionTarget(nextJourneyAfter(journeys, journey)) });
    const outcome = await recordIncidents(db, monitor.tripId, monitor.id, monitor.subjectKey, detected, now);
    const departure = status.scheduledDeparture ? new Date(status.estimatedDeparture ?? status.scheduledDeparture) : instants ? new Date(instants.departure.epochMilliseconds) : null;
    const arrival = status.scheduledArrival ? new Date(status.actualArrival ?? status.estimatedArrival ?? status.scheduledArrival) : instants ? new Date(instants.arrival.epochMilliseconds) : null;
    const next = status.status === "cancelled" || status.status === "landed" ? null : departure && arrival ? nextFlightCheck(departure, arrival, now) : new Date(now.getTime() + DAY);
    const state: FlightMonitorState = { status, failures: 0 };
    if (next) await db.update(tripguardMonitors).set({ lastCheckedAt: now, lastState: state, lastError: null, nextCheckAt: next }).where(eq(tripguardMonitors.id, monitor.id));
    else await db.update(tripguardMonitors).set({ lastCheckedAt: now, lastState: state, lastError: null, activeUntil: now }).where(eq(tripguardMonitors.id, monitor.id));
    for (const incident of outcome.created) await announce(db, monitor.tripId, `TripGuard: ${incident.detected.title}`);
    return { ok: true, ...outcome };
  } catch (error) {
    const failures = (previous.failures ?? 0) + 1;
    console.warn(`TripGuard check failed for ${ident}`, error);
    await db.update(tripguardMonitors).set({ lastCheckedAt: now, lastState: { ...previous, failures }, lastError: `Couldn't reach ${provider.name}. Trying again soon.`, nextCheckAt: retryAfterFailure(failures, now) }).where(eq(tripguardMonitors.id, monitor.id));
    return { ok: false, created: [], resolved: 0 };
  }
}

/** One scheduled pass: sync monitors, then check what's due, oldest first, up to `limit`. */
export async function runTripGuardTick({ db, provider, now = new Date(), limit = 40 }: { db: Database; provider: FlightStatusProvider | null; now?: Date; limit?: number }): Promise<TickResult> {
  const result: TickResult = { watched: 0, checked: 0, failed: 0, created: [], resolved: 0 };
  if (!provider) return result;
  result.watched = await syncFlightMonitors(db, now);
  const due = await db
    .select()
    .from(tripguardMonitors)
    .where(and(eq(tripguardMonitors.kind, "flight"), lte(tripguardMonitors.nextCheckAt, now), sql`${tripguardMonitors.activeUntil} > ${now}`))
    .orderBy(asc(tripguardMonitors.nextCheckAt))
    .limit(limit);
  for (const monitor of due) {
    if (!(await claim(db, monitor.id, now))) continue;
    const outcome = await checkFlight(db, provider, monitor, now);
    result.checked += 1;
    if (!outcome.ok) result.failed += 1;
    result.created.push(...outcome.created);
    result.resolved += outcome.resolved;
  }
  return result;
}
