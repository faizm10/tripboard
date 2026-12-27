import { generateText } from "ai";
import { routeModel } from "@/lib/agent/models";
import { startRun } from "@/lib/agent/runs";
import { bookingPrompt, parseBookingReply, type ImportedBookings } from "@/lib/booking-import";

export class ExtractUnavailableError extends Error {
  constructor() {
    super("Booking import isn't set up yet. Add AI_GATEWAY_API_KEY or OPENROUTER_API_KEY.");
    this.name = "ExtractUnavailableError";
  }
}

/** The model ran out of room or answered with nothing usable, which is not the same as finding no bookings. */
export class UnreadableReplyError extends Error {
  constructor(finishReason: string) {
    super(`The model gave no usable answer (${finishReason}).`);
    this.name = "UnreadableReplyError";
  }
}

/** Reads flights, trains, buses and hotels out of confirmation text with the extraction model, and records the run. */
export async function extractBookings({ text, tripStart, trigger, userId, tripId, signal }: { text: string; tripStart?: string; trigger: "paste" | "email" | "upload"; userId?: string | null; tripId?: string | null; signal?: AbortSignal }): Promise<ImportedBookings> {
  const routed = routeModel("extract");
  if ("error" in routed) throw new ExtractUnavailableError();
  const run = await startRun({ task: "extract", trigger, userId, tripId });
  try {
    const result = await generateText({
      model: routed.model,
      prompt: bookingPrompt(text, tripStart),
      temperature: routed.temperature,
      maxOutputTokens: routed.maxOutputTokens,
      timeout: { totalMs: 50_000 },
      abortSignal: signal,
    });
    // Asked for JSON even when there are no bookings, so a cut-off or blank reply is a failure to report.
    if (result.finishReason === "length" || !result.text.includes("{")) throw new UnreadableReplyError(result.finishReason);
    await run.finish({ status: "succeeded", model: result.response.modelId || routed.label, inputTokens: result.totalUsage.inputTokens ?? 0, outputTokens: result.totalUsage.outputTokens ?? 0 });
    return parseBookingReply(result.text);
  } catch (error) {
    await run.finish({ status: "failed", model: routed.label, error: error instanceof Error ? error.message : "failed" });
    throw error;
  }
}
