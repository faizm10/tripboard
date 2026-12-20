import { z } from "zod";
import { googleGeocode } from "@/lib/google-maps";
import { googleTransitOptions, type TransitOptionsResult } from "@/lib/transit-routes";
import { searchPlaces } from "@/lib/place-search";
import type { Option } from "./plan";

const place = z.string().trim().min(1).max(100);
export const routeInput = z.object({
  from: place,
  to: place,
  date: z.iso.date(),
  region: z.enum(["eu", "us", "local"]),
  time: z.union([z.iso.time({ precision: -1 }), z.literal("")]).optional(),
});
export const road = "https://fernbus.vercel.app";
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
export async function routes({ from, to, date, region, time }: z.infer<typeof routeInput>): Promise<Option[]> {
  const title = (from + " → " + to).slice(0, 120),
    checked = new Date().toISOString().slice(0, 10);
  if (region === "local") {
    const [a, b] = await Promise.all([googleGeocode(from), googleGeocode(to)]);
    if (!a || !b) throw Error("Check the two addresses and Google Maps setup.");
    const result = await googleTransitOptions({
      from: a.coordinates,
      to: b.coordinates,
      date,
      departureTime: time || "09:00",
    });
    if (!result?.timedForTrip) throw Error("No Google timetable for this date. Try a closer date.");
    return result.options.map((o) => ({
      title,
      kind: "Transit",
      currency: "CAD",
      start: date,
      minutes: o.minutes,
      checked,
      source:
        "https://www.google.com/maps/dir/?" +
        new URLSearchParams({ api: "1", origin: from, destination: to, travelmode: "transit" }),
      note: [o.departs, o.arrives, o.steps.map((s) => (s.kind === "ride" ? s.line : "Walk")).join(" → "), o.fare]
        .filter(Boolean)
        .join(" · "),
    }));
  }
  const { from: origin, to: destination, trips } = await coachTrips({ from, to, date, region, time });
  return trips.map((t) => {
    const [start, departure] = stamp(date, t.depMin),
      [end, arrival] = stamp(date, t.arrMin);
    return {
      title: origin.name + " → " + destination.name,
      kind: "Transit" as const,
      currency: "CAD",
      start,
      time: departure,
      end,
      arrival,
      checked,
      source: road + "/",
      note:
        t.legs.map((l) => l.mode + " " + l.routeId + " · " + l.from + " → " + l.to).join("\n") +
        "\nFernbus timetable · verify times with the operator. No fares.",
    };
  });
}
export const placesInput = z.object({ query: place, near: place });
export async function venues({ query, near }: z.infer<typeof placesInput>): Promise<Option[]> {
  const found = await searchPlaces(query, near);
  if (!found.ok || found.demo) throw Error("Live place search is unavailable.");
  return found.results.slice(0, 6).map((p) => ({
    kind: p.category === "Stay" ? "Hotel" : "Place",
    title: p.name.slice(0, 120),
    location: p.address.slice(0, 120),
    currency: "CAD",
    source: "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(p.name + " " + p.address),
  }));
}
export async function webSearch(query: string) {
  const key = process.env.FIRECRAWL_API_KEY;
  if (!key) return [];
  const res = await fetch("https://api.firecrawl.dev/v2/search", {
    method: "POST",
    signal: AbortSignal.timeout(12000),
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify({ query, limit: 4 }),
  });
  if (!res.ok) throw Error("Web search unavailable");
  return z
    .array(z.object({ url: z.httpUrl(), title: z.string(), description: z.string().optional() }))
    .parse((await res.json()).data.web);
}
