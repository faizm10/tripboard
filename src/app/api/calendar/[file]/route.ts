import { feedOwner, feedTokenFrom } from "@/lib/calendar-feed";
import { getDatabase } from "@/lib/db";
import { authBaseUrl } from "@/lib/env";
import { buildTripCalendar } from "@/lib/itinerary";
import { getViewerTrip, toTripViewer } from "@/lib/trips";

export const dynamic = "force-dynamic";

const notFound = () => new Response("This calendar link doesn't work any more.", { status: 404, headers: { "Cache-Control": "no-store" } });

/** The live calendar a calendar app fetches. It can't sign in, so the token in the address stands in for the person. */
export async function GET(request: Request, { params }: { params: Promise<{ file: string }> }) {
  const token = feedTokenFrom((await params).file);
  const db = getDatabase();
  if (!token || !db) return notFound();
  const owner = await feedOwner(db, token);
  const trip = owner && await getViewerTrip(owner.tripId, toTripViewer(owner.viewer));
  if (!trip) return notFound();
  const url = new URL(request.url);
  const layout = url.searchParams.get("view") === "trip" ? "trip" : "items";
  return new Response(await buildTripCalendar(trip, authBaseUrl() ?? url.origin, new Date(), layout), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
