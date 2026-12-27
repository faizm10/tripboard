import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import type { LanguageModel } from "ai";
import { assistantModels } from "@/lib/assistant/models";
import { envValue } from "@/lib/env";

/**
 * Which model each kind of agent work uses. Background work (reading bookings, drafting recovery
 * plans, the daily brief) runs without anyone watching, so it uses dependable paid models through
 * Vercel AI Gateway when the deployment has it, and falls back to the shared free OpenRouter models.
 */
export const AGENT_TASKS = ["extract", "plan", "recover", "brief"] as const;
export type AgentTask = (typeof AGENT_TASKS)[number];

/** Small, fast models for reading and summarising; stronger ones where judgement matters. */
export const GATEWAY_DEFAULTS: Record<AgentTask, string> = {
  extract: "anthropic/claude-haiku-5.5",
  brief: "anthropic/claude-haiku-5.5",
  plan: "anthropic/claude-sonnet-5.6",
  recover: "anthropic/claude-sonnet-5.6",
};

/**
 * Rough per-run ceilings on output, so a confused loop can't run up a bill. A model's thinking counts
 * too: reading a two-booking email can take 2,000 tokens of it before the first word of the answer.
 */
export const OUTPUT_TOKEN_BUDGET: Record<AgentTask, number> = { extract: 8_000, brief: 1_200, plan: 4_000, recover: 3_000 };

export type RoutedModel = { model: LanguageModel; label: string; paid: boolean; maxOutputTokens: number; temperature?: number };

/** Gateway is on when there's a key, or when a Vercel deployment opts in to its OIDC token. */
export function gatewayEnabled(env: Record<string, string | undefined> = process.env) {
  return Boolean(envValue("AI_GATEWAY_API_KEY") ?? (env.VERCEL && env.AGENT_USE_GATEWAY === "1" ? "on" : undefined));
}

/** AGENT_MODEL_PLAN=openai/gpt-6.1-sol and friends override one task without a code change. */
export function gatewayModelFor(task: AgentTask, env: Record<string, string | undefined> = process.env) {
  return env[`AGENT_MODEL_${task.toUpperCase()}`]?.trim() || GATEWAY_DEFAULTS[task];
}

export function routeModel(task: AgentTask): RoutedModel | { error: string } {
  const maxOutputTokens = OUTPUT_TOKEN_BUDGET[task];
  if (gatewayEnabled()) {
    const id = gatewayModelFor(task);
    // A plain "provider/model" string resolves through AI Gateway. Claude 5 models don't take a temperature.
    return { model: id, label: id, paid: true, maxOutputTokens };
  }
  const apiKey = envValue("OPENROUTER_API_KEY");
  if (!apiKey) return { error: "No AI provider is set up. Add AI_GATEWAY_API_KEY or OPENROUTER_API_KEY." };
  const models = assistantModels();
  const openrouter = createOpenRouter({ apiKey, appName: "Tripboard", appUrl: "https://usetripboard.vercel.app" });
  return { model: openrouter.chat(models[0], { models }), label: models[0], paid: false, maxOutputTokens, temperature: 0 };
}
