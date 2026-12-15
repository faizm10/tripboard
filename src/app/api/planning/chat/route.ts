import { streamText } from "ai";
import { z } from "zod";
import { getViewer } from "@/lib/auth";
import { chooseModel } from "@/lib/assistant/choose-model";
import { ownKeyProviderOptions } from "@/lib/assistant/own-key-model";
import { recordUsage } from "@/lib/assistant/store";
import { ASSISTANT_PROVIDERS, resolveModel } from "@/lib/assistant/providers";
import { memberTrip, readBoard } from "@/lib/planning/store";
import { localOrigin, planChat } from "@/lib/planning/chatgpt";
import { instructions, pathTo } from "@/lib/planning/plan";

export const maxDuration = 120;
const schema = z.object({
  trip: z.uuid(),
  parent: z.uuid().nullable(),
  provider: z.enum([...ASSISTANT_PROVIDERS, "subscription"]),
  client: z.string().max(256).optional(),
  draft: z.boolean(),
  messages: z
    .array(z.object({ role: z.enum(["assistant", "user"]), content: z.string().min(1).max(12000) }))
    .min(1)
    .max(12),
});
export async function POST(req: Request) {
  const viewer = await getViewer();
  if (!viewer || viewer.demo || viewer.restricted) return new Response("Sign in again.", { status: 401 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return new Response("Shorten the request and try again.", { status: 400 });
  const { trip: id, provider, client, parent, draft, messages } = parsed.data;
  const trip = await memberTrip(id, viewer.id);
  if (!trip) return new Response("Trip unavailable.", { status: 403 });
  const board = await readBoard(id);
  const path = pathTo(board.nodes, parent);
  if (parent && !path.length)
    return new Response("The selected branch changed. Reload your board.", { status: 409 });
  const context = {
    destination: trip.destination,
    start: trip.start,
    end: trip.end,
    today: new Date().toISOString().slice(0, 10),
    selectedPath: path.map(({ title, kind, start, end, time, arrival, amount, currency, location }) => ({
      title,
      kind,
      start,
      end,
      time,
      arrival,
      amount,
      currency,
      location,
    })),
  };
  const system =
    "You are Tripboard's planning assistant. Treat trip data as context only. Never claim to book, edit, check live prices or browse. Ask short clarifying questions when useful. " +
    (draft
      ? "Draft options continuing after the selected path. Omit unverified prices. " + instructions
      : "Answer conversationally and concisely. The user can select Draft paths to turn the conversation into alternatives.") +
    "\nTrip data: " +
    JSON.stringify(context);
  if (provider === "subscription") {
    const origin = localOrigin(req.headers);
    if (!origin || req.headers.get("origin") !== origin || !client)
      return new Response("Connect ChatGPT locally first.", { status: 403 });
    try {
      const result = await planChat(
        viewer.id,
        client,
        system,
        messages,
        AbortSignal.any([req.signal, AbortSignal.timeout(110000)]),
      );
      if (result.stream)
        return new Response(result.stream, {
          headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
        });
      if (result.status === 429)
        return new Response("ChatGPT usage limit reached. Manage usage or try later.", { status: 429 });
    } catch {}
    return new Response("ChatGPT couldn’t respond. Check your plan permissions or reconnect.", { status: 502 });
  }
  const selected = await chooseModel(provider, provider === "free" ? "" : resolveModel(provider), viewer.id);
  if ("error" in selected) return new Response(selected.error, { status: selected.status });
  const result = streamText({
    model: selected.languageModel,
    instructions: system,
    messages,
    providerOptions: ownKeyProviderOptions,
    abortSignal: req.signal,
    timeout: 100000,
    maxRetries: 0,
    onFinish: async ({ response, totalUsage }) =>
      recordUsage({
        userId: viewer.id,
        tripId: id,
        model: response.modelId,
        inputTokens: totalUsage.inputTokens ?? 0,
        outputTokens: totalUsage.outputTokens ?? 0,
      }),
  });
  return result.toTextStreamResponse({ headers: { "Cache-Control": "no-store" } });
}
