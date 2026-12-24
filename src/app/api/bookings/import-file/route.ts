import { APICallError } from "ai";
import { getViewer } from "@/lib/auth";
import { ExtractUnavailableError, extractBookings } from "@/lib/booking-extract";
import { bookingFileKind, bookingFileText, MAX_BOOKING_FILE_BYTES } from "@/lib/booking-files";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Reads bookings from an uploaded PDF, calendar (.ics) or text file. Nothing is saved; the person reviews first. */
export async function POST(request: Request) {
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Sign in to import bookings." }, { status: 401 });
  if (viewer.restricted) return Response.json({ error: "Your account has been restricted." }, { status: 403 });

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return Response.json({ error: "Choose a PDF or calendar file." }, { status: 400 });
  if (file.size > MAX_BOOKING_FILE_BYTES) return Response.json({ error: "That file is over 4 MB. Try the PDF of just the confirmation." }, { status: 413 });
  const kind = bookingFileKind(file.name, file.type);
  if (!kind) return Response.json({ error: "Tripboard can read PDFs, calendar (.ics) files and text files." }, { status: 415 });
  const tripStart = String(form?.get("tripStart") ?? "").slice(0, 10) || undefined;

  let text: string;
  try {
    text = await bookingFileText(new Uint8Array(await file.arrayBuffer()), kind);
  } catch (error) {
    console.warn("Couldn't read booking file", error);
    return Response.json({ error: "Couldn't open that file. If it's a PDF, check it isn't password-protected." }, { status: 422 });
  }
  if (text.length < 20) return Response.json({ error: kind === "pdf" ? "That PDF has no text in it (it may be a scan). Paste the email instead." : "That file is empty." }, { status: 422 });

  try {
    const found = await extractBookings({ text, tripStart, trigger: "upload", userId: viewer.id, signal: request.signal });
    return Response.json(found, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof ExtractUnavailableError) return Response.json({ error: error.message }, { status: 503 });
    if (APICallError.isInstance(error) && error.statusCode === 429) return Response.json({ error: "The free AI models are busy right now. Give it a minute and try again." }, { status: 503 });
    console.error(error);
    return Response.json({ error: "Couldn't read that file. Try again, or add it by hand." }, { status: 502 });
  }
}
