import { afterEach, describe, expect, it, vi } from "vitest";
import { gatewayEnabled, gatewayModelFor, GATEWAY_DEFAULTS, routeModel } from "./models";

afterEach(() => vi.unstubAllEnvs());

describe("gatewayEnabled", () => {
  it("is on with a gateway key", () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "vck_test");
    expect(gatewayEnabled()).toBe(true);
  });

  it("needs an explicit opt-in to use Vercel's OIDC token", () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "");
    expect(gatewayEnabled({ VERCEL: "1" })).toBe(false);
    expect(gatewayEnabled({ VERCEL: "1", AGENT_USE_GATEWAY: "1" })).toBe(true);
  });
});

describe("gatewayModelFor", () => {
  it("uses the default unless the task is overridden", () => {
    expect(gatewayModelFor("extract", {})).toBe(GATEWAY_DEFAULTS.extract);
    expect(gatewayModelFor("plan", { AGENT_MODEL_PLAN: " openai/gpt-6.1-sol " })).toBe("openai/gpt-6.1-sol");
  });
});

describe("gateway defaults", () => {
  it("spells versions with a dot, as AI Gateway and AGENT_MODEL_PRICES do", () => {
    for (const model of Object.values(GATEWAY_DEFAULTS)) expect(model).toMatch(/^anthropic\/claude-[a-z]+-\d+\.\d+$/);
  });
});

describe("routeModel", () => {
  it("routes through the gateway as a paid model with a budget", () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "vck_test");
    const routed = routeModel("recover");
    expect(routed).toMatchObject({ label: GATEWAY_DEFAULTS.recover, paid: true, maxOutputTokens: 3000 });
    // Claude 5 models don't take sampling settings.
    expect(routed).not.toHaveProperty("temperature");
  });

  it("falls back to the free OpenRouter models", () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "");
    vi.stubEnv("OPENROUTER_API_KEY", "sk-or-test");
    expect(routeModel("extract")).toMatchObject({ paid: false, temperature: 0 });
  });

  it("explains when no provider is set up", () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "");
    vi.stubEnv("OPENROUTER_API_KEY", "");
    expect(routeModel("brief")).toHaveProperty("error");
  });
});
