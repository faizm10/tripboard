import { z } from "zod";
import { envValue } from "@/lib/env";

/** USD per million tokens. */
export type ModelPrice = { input: number; output: number };

const pricesSchema = z.record(z.string(), z.object({ input: z.number().nonnegative(), output: z.number().nonnegative() }));

/**
 * Model prices come from AGENT_MODEL_PRICES, a JSON map such as {"anthropic/claude-haiku-5.5":{"input":1,"output":5}},
 * because list prices change and differ by provider. Free OpenRouter models (":free") cost nothing.
 */
export function modelPrices(value = envValue("AGENT_MODEL_PRICES")): Record<string, ModelPrice> {
  if (!value) return {};
  try {
    return pricesSchema.parse(JSON.parse(value));
  } catch {
    console.warn("AGENT_MODEL_PRICES isn't valid JSON of {model: {input, output}}; ignoring it.");
    return {};
  }
}

/** The cost of some usage in USD, or null when the model has no known price. */
export function usageCost(model: string, inputTokens: number, outputTokens: number, prices: Record<string, ModelPrice>) {
  if (/:free$/.test(model)) return 0;
  const price = prices[model] ?? Object.entries(prices).find(([name]) => model.endsWith(name) || name.endsWith(model))?.[1];
  if (!price) return null;
  return (inputTokens * price.input + outputTokens * price.output) / 1_000_000;
}
