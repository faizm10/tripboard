import { z } from "zod";
import type { DayHours, RegularHours } from "@/lib/day-context";
import { googleOpeningHours } from "@/lib/google-maps";
import { hoursOn, readPlaceHours, savePlaceHours, type WeeklyHours } from "@/lib/place-hours";

export const dynamic = "force-dynamic";

const dateSchema = z.iso.date();
const unknown: DayHours = { status: "unknown", text: "" };

async function foursquareHours(placeId: string): Promise<RegularHours[] | null> {
  const apiKey = process.env.FOURSQUARE_API_KEY;
  if (!apiKey) return null;
  const response = await fetch(`https://places-api.foursquare.com/places/${encodeURIComponent(placeId)}?fields=hours`, {
    headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json", "X-Places-Api-Version": "2025-06-17" },
    cache: "no-store",
  });
  if (!response.ok) return null;
  const body = await response.json() as { hours?: { regular?: RegularHours[] } };
  return body.hours?.regular ?? null;
}

/** Google first, then Foursquare. An empty list means the provider doesn't know. */
async function fetchWeeklyHours(placeId: string): Promise<WeeklyHours | null> {
  const weekdayDescriptions = await googleOpeningHours(placeId).catch(() => null);
  if (weekdayDescriptions?.length) return { provider: "google", weekdayDescriptions };
  const regularHours = await foursquareHours(placeId).catch(() => null);
  if (regularHours?.length) return { provider: "foursquare", regularHours };
  return null;
}

/**
 * Whether a saved place is open on a trip day. A place's weekly hours are kept in Postgres for 30 days,
 * so only the first look, or the first after that, asks Google or Foursquare.
 */
export async function GET(request: Request, { params }: { params: Promise<{ fsqPlaceId: string }> }) {
  const { fsqPlaceId } = await params;
  const date = dateSchema.safeParse(new URL(request.url).searchParams.get("date"));
  if (!date.success) return Response.json({ error: "Choose a day." }, { status: 400 });
  const headers = { "Cache-Control": "no-store" };
  if (fsqPlaceId.startsWith("demo-")) return Response.json(unknown, { headers });

  const saved = await readPlaceHours(fsqPlaceId);
  if (saved) return Response.json(hoursOn(saved, date.data), { headers });

  const fetched = await fetchWeeklyHours(fsqPlaceId);
  if (!fetched) return Response.json(unknown, { headers });
  await savePlaceHours(fsqPlaceId, fetched);
  return Response.json(hoursOn(fetched, date.data), { headers });
}
