/** Coach and train timetables between cities from the Fernbus service, used by the day transit planner. */
import { z } from "zod";
import type { TransitOptionsResult } from "@/lib/transit-routes";

const road = "https://fernbus.vercel.app";
async function request(path: string, body?: object) {
  const res = await fetch(road + path, {
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
    ...(body
      ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
      : {}),
  });
  if (!res.ok) throw Error("Timetable unavailable. Please try again later.");
  return res.json();
}
const cities = z.array(z.object({ id: z.string(), name: z.string(), country: z.string() }));
const timetable = z.object({
  nextDate: z.iso.date().nullish(),
  trips: z.array(
    z.object({
      depMin: z.int().nonnegative(),
      arrMin: z.int().nonnegative(),
      legs: z.array(z.object({ routeId: z.string(), from: z.string(), to: z.string(), mode: z.string() })),
    }),
  ),
});
export function stamp(date: string, minutes: number) {
  const iso = new Date(Date.parse(date) + minutes * 60000).toISOString();
  return [iso.slice(0, 10), iso.slice(11, 16)];
}

/** A timetable miss that still names the next day a coach runs, when Fernbus has one. */
export class CoachTimetableError extends Error {
  nextDate?: string;
  constructor(message: string, nextDate?: string | null) {
    super(message);
    this.name = "CoachTimetableError";
    if (nextDate) this.nextDate = nextDate;
  }
}
type CoachQuery = { from: string; to: string; date: string; region: "eu" | "us"; time?: string };
async function resolveCity(q: string, region: "eu" | "us") {
  const [name, country] = q.split(",").map((s) => s.trim());
  const matches = cities
    .parse(await request("/api/places?" + new URLSearchParams({ q: name, region })))
    .filter((c) => !country || c.country.toLowerCase() === country.toLowerCase());
  const exact = matches.filter((c) => c.name.toLowerCase() === name.toLowerCase());
  if (exact.length === 1) return exact[0];
  if (matches.length === 1) return matches[0];
  throw Error(
    matches.length
      ? "Specify a city and country code, e.g. " +
          matches
            .slice(0, 3)
            .map((c) => c.name + ", " + c.country)
            .join(" or ")
      : "City not found in this network: " + q,
  );
}
async function coachTrips({ from, to, date, region, time }: CoachQuery) {
  const [a, b] = await Promise.all([resolveCity(from, region), resolveCity(to, region)]);
  const { trips, nextDate } = timetable.parse(
    await request("/api/plan", { originId: a.id, destinationId: b.id, date, region }),
  );
  if (!trips.length)
    throw new CoachTimetableError(
      "No direct or one-change trip found for " +
        from +
        " → " +
        to +
        " on " +
        date +
        ". " +
        (nextDate
          ? "Next scheduled date: " + nextDate + "."
          : "The schedule may not cover this date or the journey may need more transfers. Try searching in shorter legs."),
      nextDate,
    );
  const matches = trips.filter((t) => !time || t.depMin >= 1440 || stamp(date, t.depMin)[1] >= time);
  if (!matches.length) throw Error("No departures after " + time + ". Clear Leave after to see earlier trips.");
  return { from: a, to: b, trips: matches.slice(0, 6) };
}
export async function fernbusTransitOptions(input: CoachQuery): Promise<TransitOptionsResult> {
  const { trips } = await coachTrips(input);
  return {
    timedForTrip: true,
    options: trips.map((trip) => {
      const [departDate, departs] = stamp(input.date, trip.depMin);
      const [arriveDate, arrives] = stamp(input.date, trip.arrMin);
      return {
        minutes: Math.max(1, trip.arrMin - trip.depMin),
        departs,
        arrives,
        departDate,
        arriveDate,
        transfers: Math.max(0, trip.legs.length - 1),
        steps: trip.legs.map((leg) => ({
          kind: "ride" as const,
          line: leg.routeId,
          vehicle: leg.mode === "train" ? "Train" : "Bus",
          from: leg.from,
          to: leg.to,
        })),
      };
    }),
  };
}
