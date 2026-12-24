import { and, asc, eq, gt, inArray, lte, ne, sql } from "drizzle-orm";
import { countryFromDestination } from "@/lib/dates";
import type { getDatabase } from "@/lib/db";
import { tripCities, tripguardMonitors, tripHotels, tripPlaces, trips } from "@/lib/db/schema";
import { nextSlowCheck, retryAfterFailure } from "./cadence";
import { announce, claim, recordIncidents, type NewIncident } from "./incidents";
import { detectAdvisory, detectWeather } from "./detect-conditions";
import { advisoriesFor, fetchAdvisoryFeeds, normalizeCountry, type AdvisoryFeeds } from "./providers/advisories";
import { forecastDays, inUnitedStates, nwsAlerts } from "./providers/weather";

type Database = NonNullable<ReturnType<typeof getDatabase>>;

/** What a weather or advisory monitor remembers: a label to show, a one-line summary and failures in a row. */
export type ConditionState = { label: string; summary?: string; failures?: number };

const DAY = 86_400_000;
const isoDay = (date: Date) => date.toISOString().slice(0, 10);
const asDay = (value: unknown) => (value ? String(value).slice(0, 10) : null);
export const countryKey = (country: string) => normalizeCountry(country).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** The dates to watch weather for: the part of a stay within the next week. */
export function forecastWindow(start: string, end: string, now: Date) {
  const from = start > isoDay(now) ? start : isoDay(now);
  const horizon = isoDay(new Date(now.getTime() + 7 * DAY));
  const to = end < horizon ? end : horizon;
  return from <= to ? { from, to } : null;
}

/** Keeps a weather monitor per city in the coming week and an advisory monitor per country in the next two months. */
export async function syncConditionMonitors(db: Database, now: Date) {
  const today = isoDay(now);
  const rows = await db
    .select({ cityId: tripCities.id, cityName: tripCities.name, country: tripCities.country, cityStart: tripCities.startDate, cityEnd: tripCities.endDate, tripId: trips.id, destination: trips.destination, tripStart: trips.startDate, tripEnd: trips.endDate })
    .from(trips)
    .leftJoin(tripCities, eq(tripCities.tripId, trips.id))
    .where(and(sql`${trips.endDate} >= ${today}`, sql`${trips.startDate} <= ${isoDay(new Date(now.getTime() + 60 * DAY))}`));
  const monitors: (typeof tripguardMonitors.$inferInsert)[] = [];
  const countries = new Map<string, typeof tripguardMonitors.$inferInsert>();
  for (const row of rows) {
    const tripEnd = asDay(row.tripEnd)!;
    const country = row.country?.trim() || countryFromDestination(row.destination);
    if (country) {
      const key = `${row.tripId}:${countryKey(country)}`;
      if (!countries.has(key)) countries.set(key, { tripId: row.tripId, kind: "advisory", subjectKey: `country:${countryKey(country)}`, nextCheckAt: now, activeUntil: new Date(Date.parse(`${tripEnd}T00:00:00Z`) + DAY), lastState: { label: country } satisfies ConditionState });
    }
    if (!row.cityId) continue;
    const start = asDay(row.cityStart) ?? asDay(row.tripStart)!;
    const end = asDay(row.cityEnd) ?? tripEnd;
    if (!forecastWindow(start, end, now)) continue;
    monitors.push({ tripId: row.tripId, kind: "weather", subjectKey: `city:${row.cityId}`, nextCheckAt: now, activeUntil: new Date(Date.parse(`${end}T00:00:00Z`) + DAY), lastState: { label: row.cityName ?? "this city" } satisfies ConditionState });
  }
  const all = [...monitors, ...countries.values()];
  if (all.length) await db.insert(tripguardMonitors).values(all).onConflictDoNothing();
  return all.length;
}

/** Where to check a city's weather: its first hotel, else the middle of its saved places. */
export async function cityPoint(db: Database, cityId: string) {
  const [hotel] = await db.select({ latitude: tripHotels.latitude, longitude: tripHotels.longitude }).from(tripHotels).where(eq(tripHotels.cityId, cityId)).limit(1);
  if (hotel) return hotel;
  const places = await db.select({ latitude: tripPlaces.latitude, longitude: tripPlaces.longitude }).from(tripPlaces).where(and(eq(tripPlaces.cityId, cityId), ne(tripPlaces.latitude, 0))).limit(50);
  if (!places.length) return null;
  return { latitude: places.reduce((sum, place) => sum + place.latitude, 0) / places.length, longitude: places.reduce((sum, place) => sum + place.longitude, 0) / places.length };
}

type Monitor = typeof tripguardMonitors.$inferSelect;
type Outcome = { ok: boolean; created: NewIncident[]; resolved: number };

async function finish(db: Database, monitor: Monitor, now: Date, state: ConditionState, error: string | null, next: Date) {
  await db.update(tripguardMonitors).set({ lastCheckedAt: now, lastState: state, lastError: error, nextCheckAt: next }).where(eq(tripguardMonitors.id, monitor.id));
}

async function checkWeather(db: Database, monitor: Monitor, state: ConditionState, now: Date): Promise<Outcome> {
  const cityId = monitor.subjectKey.replace(/^city:/, "");
  const [city] = await db
    .select({ name: tripCities.name, start: tripCities.startDate, end: tripCities.endDate, tripStart: trips.startDate, tripEnd: trips.endDate })
    .from(tripCities)
    .innerJoin(trips, eq(trips.id, tripCities.tripId))
    .where(eq(tripCities.id, cityId))
    .limit(1);
  if (!city) {
    await db.delete(tripguardMonitors).where(eq(tripguardMonitors.id, monitor.id));
    return { ok: true, created: [], resolved: 0 };
  }
  const window = forecastWindow(asDay(city.start) ?? asDay(city.tripStart)!, asDay(city.end) ?? asDay(city.tripEnd)!, now);
  const label = city.name;
  if (!window) {
    await finish(db, monitor, now, { label }, null, nextSlowCheck("weather", now));
    return { ok: true, created: [], resolved: 0 };
  }
  const point = await cityPoint(db, cityId);
  if (!point) {
    await finish(db, monitor, now, { label }, `Add a hotel or a place in ${label} so TripGuard knows where to check the weather.`, new Date(now.getTime() + DAY));
    return { ok: false, created: [], resolved: 0 };
  }
  const days = await forecastDays(point.latitude, point.longitude, window.from, window.to);
  const soon = window.from <= isoDay(new Date(now.getTime() + 2 * DAY));
  const alerts = soon && inUnitedStates(point.latitude, point.longitude) ? await nwsAlerts(point.latitude, point.longitude).catch(() => []) : [];
  const detected = detectWeather({ cityId, cityName: label, days, alerts });
  const outcome = await recordIncidents(db, monitor.tripId, monitor.id, monitor.subjectKey, detected, now);
  const summary = detected.length ? `${detected.length} weather warning${detected.length === 1 ? "" : "s"}` : `Forecast looks fine through ${window.to}`;
  await finish(db, monitor, now, { label, summary, failures: 0 }, null, nextSlowCheck("weather", now));
  for (const incident of outcome.created) await announce(db, monitor.tripId, `TripGuard: ${incident.detected.title}`);
  return { ok: true, ...outcome };
}

async function checkAdvisory(db: Database, monitor: Monitor, state: ConditionState, now: Date, feeds: () => Promise<AdvisoryFeeds>): Promise<Outcome> {
  const advisories = advisoriesFor(state.label, await feeds());
  const detected = detectAdvisory({ countryKey: monitor.subjectKey.replace(/^country:/, ""), country: state.label, advisories });
  const outcome = await recordIncidents(db, monitor.tripId, monitor.id, monitor.subjectKey, detected, now);
  const summary = advisories.length ? advisories.map((advisory) => `${advisory.source}: ${advisory.advice || `level ${advisory.level}`}`).join(" · ") : "No advisory found for this name";
  await finish(db, monitor, now, { label: state.label, summary, failures: 0 }, advisories.length ? null : `Couldn't match “${state.label}” to a country. Use its full English name.`, nextSlowCheck("advisory", now));
  for (const incident of outcome.created) await announce(db, monitor.tripId, `TripGuard: ${incident.detected.title}`);
  return { ok: true, ...outcome };
}

/** One pass over due weather and advisory monitors. Advisory feeds are fetched at most once per pass. */
export async function runConditionChecks({ db, now = new Date(), limit = 40 }: { db: Database; now?: Date; limit?: number }) {
  const result = { watched: await syncConditionMonitors(db, now), checked: 0, failed: 0, created: [] as NewIncident[], resolved: 0 };
  let feeds: Promise<AdvisoryFeeds> | null = null;
  const loadFeeds = () => (feeds ??= fetchAdvisoryFeeds());
  const due = await db
    .select()
    .from(tripguardMonitors)
    .where(and(inArray(tripguardMonitors.kind, ["weather", "advisory"]), lte(tripguardMonitors.nextCheckAt, now), gt(tripguardMonitors.activeUntil, now)))
    .orderBy(asc(tripguardMonitors.nextCheckAt))
    .limit(limit);
  for (const monitor of due) {
    if (!(await claim(db, monitor.id, now))) continue;
    const state = (monitor.lastState ?? { label: monitor.subjectKey }) as ConditionState;
    result.checked += 1;
    try {
      const outcome = monitor.kind === "weather" ? await checkWeather(db, monitor, state, now) : await checkAdvisory(db, monitor, state, now, loadFeeds);
      if (!outcome.ok) result.failed += 1;
      result.created.push(...outcome.created);
      result.resolved += outcome.resolved;
    } catch (error) {
      result.failed += 1;
      const failures = (state.failures ?? 0) + 1;
      console.warn(`TripGuard ${monitor.kind} check failed`, error);
      await finish(db, monitor, now, { ...state, failures }, `Couldn't reach the ${monitor.kind === "weather" ? "forecast" : "advisory"} service. Trying again soon.`, retryAfterFailure(failures, now));
    }
  }
  return result;
}
