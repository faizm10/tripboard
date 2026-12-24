import { APICallError } from "ai";
import { z } from "zod";
import { getViewer } from "@/lib/auth";
import { ExtractUnavailableError, extractBookings } from "@/lib/booking-extract";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const requestSchema = z.object({
  text: z.string().trim().min(20).max(20_000),
  tripStart: z.iso.date().optional().or(z.literal("")),
});

export async function POST(request: Request) {
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Sign in to import bookings." }, { status: 401 });
  if (viewer.restricted) return Response.json({ error: "Your account has been restricted." }, { status: 403 });

  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Paste the full confirmation email, at least a couple of lines." }, { status: 400 });

  try {
    const found = await extractBookings({ text: parsed.data.text, tripStart: parsed.data.tripStart || undefined, trigger: "paste", userId: viewer.id, signal: request.signal });
    return Response.json(found, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof ExtractUnavailableError) return Response.json({ error: error.message }, { status: 503 });
    if (APICallError.isInstance(error) && error.statusCode === 429) {
      return Response.json({ error: "The free AI models are busy right now. Give it a minute and try again." }, { status: 503 });
    }
    console.error(error);
    return Response.json({ error: "Couldn't read that confirmation. Try again, or add it by hand." }, { status: 502 });
  }
}
