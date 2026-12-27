import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { generateText } from "ai";
import { describe, expect, it } from "vitest";
import { routeModel } from "@/lib/agent/models";
import { bookingPrompt, parseBookingReply } from "@/lib/booking-import";
import { scoreExtraction, summarize, type ExpectedBookings, type ExtractionScore } from "@/lib/evals/score";

/**
 * Runs the booking extraction model over synthetic confirmation emails and scores what it returns.
 * Needs a model key (AI_GATEWAY_API_KEY or OPENROUTER_API_KEY); without one the suite is skipped.
 * Run with `npm run eval`. Change the model with AGENT_MODEL_EXTRACT to compare.
 */
type Case = { name: string; tripStart?: string; email: string; expected: ExpectedBookings };

const directory = join(process.cwd(), "evals/booking-extraction");
const cases: Case[] = readdirSync(directory).filter((file) => file.endsWith(".json")).sort().map((file) => JSON.parse(readFileSync(join(directory, file), "utf8")) as Case);
const routed = routeModel("extract");
const scores: ExtractionScore[] = [];

describe.skipIf("error" in routed)(`booking extraction (${"error" in routed ? "no model" : routed.label})`, () => {
  for (const testCase of cases) {
    it(testCase.name, async () => {
      if ("error" in routed) return;
      const result = await generateText({ model: routed.model, prompt: bookingPrompt(testCase.email, testCase.tripStart), temperature: routed.temperature, maxOutputTokens: routed.maxOutputTokens });
      const score = scoreExtraction(testCase.expected, parseBookingReply(result.text));
      scores.push(score);
      if (score.mistakes.length) console.info(`${testCase.name}:\n  ${score.mistakes.join("\n  ")}`);
      expect(score.recall, "missed bookings").toBeGreaterThanOrEqual(0.5);
    });
  }

  it("meets the overall bar", () => {
    const total = summarize(scores);
    console.info(`Booking extraction: ${JSON.stringify(total)}`);
    expect(total.recall).toBeGreaterThanOrEqual(0.8);
    expect(total.precision).toBeGreaterThanOrEqual(0.8);
    expect(total.fieldAccuracy).toBeGreaterThanOrEqual(0.85);
  });
});
