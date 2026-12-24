import { Temporal } from "@js-temporal/polyfill";
import { findAirports } from "airport-data-js/lite";
import { and, asc, eq, inArray, lte, ne, sql } from "drizzle-orm";
import type { getDatabase } from "@/lib/db";
import { authUsers } from "@/lib/db/auth-schema";
import { notificationSettings, tripAgendaItems, tripBriefs, tripDayNotes, tripFlights, tripguardIncidents, tripHotels, tripMembers, trips } from "@/lib/db/schema";
import type { MessagingChannel, OutgoingMessage } from "@/lib/notify/message";
import { DEFAULT_NOTIFICATION_SETTINGS, type NotificationSettings } from "@/lib/notify/settings";
import { forecastDays } from "@/lib/tripguard/providers/weather";
import { composeBrief, type BriefJourney } from "./compose";

type Database = NonNullable<ReturnType<typeof getDatabase>>;
type JourneyRow = { departureAirport: string; arrivalAirport: string; plannedDate: string; arrivalDate: string; departureTime: string };

export const BRIEF_HOUR = 7;
const DAY = 86_400_000;
const asDay = (value: unknown) => String(value).slice(0, 10);

async function zoneOf(iata: string) {
  const code = iata.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) return null;
  return (await findAirports({ iata: code }))[0]?.time ?? null;
}

/**
 * Where the group wakes up on a day, as a time zone: the airport of the last arrival before it, else the
 * first departure. Ground journeys have free-text stations, so only airports count. UTC when unknown.
 */
export async function briefZone(journeys: JourneyRow[], utcDate: string) {
  const sorted = [...journeys].sort((left, right) => `${left.plannedDate} ${left.departureTime}`.localeCompare(`${right.plannedDate} ${right.departureTime}`));
  const arrived = sorted.filter((journey) => journey.arrivalDate < utcDate).at(-1);
  const zone = (arrived && await zoneOf(arrived.arrivalAirport)) || (sorted[0] && await zoneOf(sorted[0].departureAirport));
  return zone || "UTC";
}

/** The local date and hour in a zone at an instant. */
export function localClock(zone: string, now: Date) {
  const local = Temporal.Instant.from(now.toISOString()).toZonedDateTimeISO(zone);
  return { date: local.toPlainDate().toString(), hour: local.hour };
}

const label = (row: { airline: string; flightNumber: string; mode: string }) => [row.airline, row.flightNumber].filter(Boolean).join(" ") || (row.mode === "train" ? "Train" : row.mode === "bus" ? "Bus" : "Flight");

/** Sends each trip's morning brief once, at 07:00 local time on every day of the trip. */
export async function runDailyBriefs({ db, channels, origin, now = new Date() }: { db: Database; channels: MessagingChannel[]; origin: string; now?: Date }) {
  const live = channels.filter((channel) => channel.available());
  const result = { trips: 0, sent: 0 };
  if (!live.length) return result;
  const today = now.toISOString().slice(0, 10);
  const candidates = await db
    .select({ id: trips.id, title: trips.title, startDate: trips.startDate, endDate: trips.endDate })
    .from(trips)
    .where(and(lte(trips.startDate, new Date(now.getTime() + DAY).toISOString().slice(0, 10)), sql`${trips.endDate} >= ${new Date(now.getTime() - DAY).toISOString().slice(0, 10)}`));

  for (const trip of candidates) {
    const flights = (await db.select().from(tripFlights).where(eq(tripFlights.tripId, trip.id)).orderBy(asc(tripFlights.plannedDate), asc(tripFlights.departureTime)))
      .map((row) => ({ ...row, plannedDate: asDay(row.plannedDate), arrivalDate: asDay(row.arrivalDate) }));
    const zone = await briefZone(flights.filter((row) => row.mode === "flight"), today);
    const clock = localClock(zone, now);
    const start = asDay(trip.startDate);
    const end = asDay(trip.endDate);
    if (clock.hour !== BRIEF_HOUR || clock.date < start || clock.date > end) continue;

    const [claimed] = await db.insert(tripBriefs).values({ tripId: trip.id, date: clock.date }).onConflictDoNothing().returning({ tripId: tripBriefs.tripId });
    if (!claimed) continue;
    result.trips += 1;

    const date = clock.date;
    const [plans, notes, hotels, alerts] = await Promise.all([
      db.select({ time: tripAgendaItems.startTime, title: tripAgendaItems.title }).from(tripAgendaItems).where(and(eq(tripAgendaItems.tripId, trip.id), eq(tripAgendaItems.plannedDate, date), eq(tripAgendaItems.completed, false))).orderBy(asc(tripAgendaItems.startTime), asc(tripAgendaItems.sortOrder)),
      db.select({ note: tripDayNotes.note }).from(tripDayNotes).where(and(eq(tripDayNotes.tripId, trip.id), eq(tripDayNotes.plannedDate, date))).orderBy(asc(tripDayNotes.sortOrder)),
      db.select({ name: tripHotels.name, latitude: tripHotels.latitude, longitude: tripHotels.longitude, startDate: tripHotels.startDate, endDate: tripHotels.endDate }).from(tripHotels).where(and(eq(tripHotels.tripId, trip.id), ne(tripHotels.status, "shortlisted"), lte(tripHotels.startDate, date), sql`${tripHotels.endDate} > ${date}`)),
      db.select({ title: tripguardIncidents.title }).from(tripguardIncidents).where(and(eq(tripguardIncidents.tripId, trip.id), eq(tripguardIncidents.status, "open"), ne(tripguardIncidents.severity, "info"))).limit(3),
    ]);
    const stay = hotels[0] ?? null;
    const weather = stay ? (await forecastDays(stay.latitude, stay.longitude, date, date).catch(() => []))[0] ?? null : null;
    const journeys: BriefJourney[] = flights.filter((row) => row.plannedDate === date).map((row) => ({ label: label(row), from: row.departureAirport, to: row.arrivalAirport, departs: row.departureTime, arrives: row.arrivalTime, arrivalDate: row.arrivalDate, date: row.plannedDate }));
    const brief = composeBrief({
      tripTitle: trip.title,
      date,
      dayNumber: Math.round((Date.parse(date) - Date.parse(start)) / DAY) + 1,
      totalDays: Math.round((Date.parse(end) - Date.parse(start)) / DAY) + 1,
      journeys,
      plans,
      notes: notes.map((row) => row.note),
      stayTonight: stay?.name ?? null,
      weather,
      alerts: alerts.map((row) => row.title),
    });

    const members = await db.select({ userId: tripMembers.userId, name: tripMembers.displayName }).from(tripMembers).where(eq(tripMembers.tripId, trip.id));
    const ids = members.map((member) => member.userId);
    const [emails, settingsRows] = ids.length
      ? await Promise.all([
        db.select({ id: authUsers.id, email: authUsers.email }).from(authUsers).where(inArray(authUsers.id, ids)).catch(() => []),
        db.select().from(notificationSettings).where(inArray(notificationSettings.userId, ids)),
      ])
      : [[], []];
    const emailOf = new Map(emails.map((row) => [String(row.id), row.email]));
    const settingsOf = new Map(settingsRows.map((row) => [row.userId, row as NotificationSettings]));
    const message: OutgoingMessage = { ...brief, url: `${origin.replace(/\/$/, "")}/trips/${trip.id}`, severity: "info", tag: `brief:${trip.id}:${date}` };
    let reached = 0;
    for (const member of members) {
      const settings = settingsOf.get(member.userId) ?? DEFAULT_NOTIFICATION_SETTINGS;
      if (!settings.dailyBrief) continue;
      let delivered = false;
      for (const channel of live) {
        if (channel.name === "email" ? !settings.email : !settings.push) continue;
        const outcome = await channel.send({ userId: member.userId, name: member.name, email: emailOf.get(member.userId) ?? null }, message).catch(() => ({ sent: false }));
        delivered ||= outcome.sent;
      }
      if (delivered) reached += 1;
    }
    result.sent += reached;
    await db.update(tripBriefs).set({ recipients: reached }).where(and(eq(tripBriefs.tripId, trip.id), eq(tripBriefs.date, date)));
  }
  return result;
}
