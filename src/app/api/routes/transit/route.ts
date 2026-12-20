import { CoachTimetableError, fernbusTransitOptions } from "@/lib/planning/research";
import { googleTransitOptions } from "@/lib/transit-routes";
import { transitOptionsSchema } from "@/lib/validators";

const noStore = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  const parsed = transitOptionsSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid transit request." }, { status: 400, headers: noStore });
  if ("source" in parsed.data) {
    try {
      return Response.json(await fernbusTransitOptions({
        from: parsed.data.from,
        to: parsed.data.to,
        date: parsed.data.date,
        region: parsed.data.region,
        time: parsed.data.departureTime,
      }), { headers: noStore });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Timetable unavailable. Please try again later.";
      const known = /^(No direct or one-change|No departures after|Specify a city|City not found|Timetable unavailable)/.test(message);
      const nextDate = error instanceof CoachTimetableError ? error.nextDate : undefined;
      return Response.json(
        { error: known ? message : "Timetable unavailable. Please try again later.", ...(nextDate ? { nextDate } : {}) },
        { status: known ? 422 : 502, headers: noStore },
      );
    }
  }
  const result = await googleTransitOptions(parsed.data).catch(() => null);
  if (!result) return Response.json({ error: "Transit options are unavailable right now." }, { status: 502, headers: noStore });
  return Response.json(result, { headers: noStore });
}
