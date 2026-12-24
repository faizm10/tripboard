import { APICallError, generateText } from "ai";
import { z } from "zod";
import { routeModel } from "@/lib/agent/models";
import { startRun } from "@/lib/agent/runs";
import { getViewer } from "@/lib/auth";
import { bookingPrompt, parseBookingReply } from "@/lib/booking-import";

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

  const routed = routeModel("extract");
  if ("error" in routed) return Response.json({ error: "Booking import isn't set up yet. Add AI_GATEWAY_API_KEY or OPENROUTER_API_KEY." }, { status: 503 });

  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Paste the full confirmation email, at least a couple of lines." }, { status: 400 });

  const run = await startRun({ task: "extract", trigger: "paste", userId: viewer.id });
  try {
    const result = await generateText({
      model: routed.model,
      prompt: bookingPrompt(parsed.data.text, parsed.data.tripStart || undefined),
      temperature: 0,
      maxOutputTokens: routed.maxOutputTokens,
      timeout: { totalMs: 50_000 },
      abortSignal: request.signal,
    });
    await run.finish({ status: "succeeded", model: result.response.modelId || routed.label, inputTokens: result.totalUsage.inputTokens ?? 0, outputTokens: result.totalUsage.outputTokens ?? 0 });
    return Response.json(parseBookingReply(result.text), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    await run.finish({ status: "failed", model: routed.label, error: error instanceof Error ? error.message : "failed" });
    if (APICallError.isInstance(error) && error.statusCode === 429) {
      return Response.json({ error: "The free AI models are busy right now. Give it a minute and try again." }, { status: 503 });
    }
    console.error(error);
    return Response.json({ error: "Couldn't read that confirmation. Try again, or add it by hand." }, { status: 502 });
  }
}
