// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { latestFreeModels, latestModels, newestFreeModels, newestModels } from "@/lib/assistant/latest-models";
import { DEFAULT_ASSISTANT_MODELS } from "@/lib/assistant/models";
import { PROVIDER_INFO } from "@/lib/assistant/providers";

const ids = (models: { id: string }[]) => models.map((model) => model.id);

describe("newest models", () => {
  it("moves each Claude line up and ignores dated ids", () => {
    const models = newestModels("anthropic", ["claude-opus-5-6", "claude-opus-5-10", "claude-opus-4-20250514", "claude-sonnet-6", "claude-haiku-5-5"]);
    expect(models.map((model) => model.label)).toEqual(["Claude Sonnet 6", "Claude Opus 5.10", "Claude Haiku 5.5"]);
    expect(models[1]).toEqual({ family: "opus", id: "claude-opus-5-10", label: "Claude Opus 5.10" });
  });

  it("skips special editions and previews", () => {
    expect(ids(newestModels("openai", ["gpt-6.4-terra", "gpt-7-terra-pro", "gpt-7-cyber", "gpt-6.2-sol", "gpt-6-luna"]))).toEqual(["gpt-6.4-terra", "gpt-6.2-sol", "gpt-6-luna"]);
    expect(ids(newestModels("google", ["gemini-3.9-flash", "gemini-4-flash-preview", "gemini-5-flash-lite", "gemini-4.5-carbon"]))).toEqual(["gemini-3.9-flash", "gemini-4.5-carbon"]);
  });

  it("picks the newest Grok, not its dated or media models", () => {
    expect(newestModels("xai", ["grok-4.7", "grok-5", "grok-4.20-0309-reasoning", "grok-imagine-image"])).toEqual([{ family: "grok", id: "grok-5", label: "Grok 5" }]);
    expect(ids(newestModels("xai", ["grok-4.20", "grok-4.7", "grok-4.3"]))).toEqual(["grok-4.7"]);
  });

  it("uses an older version when that's all the key can reach, and the built-in one when a line isn't listed", () => {
    expect(ids(newestModels("anthropic", ["claude-opus-5-5"]))).toEqual(["claude-sonnet-5-6", "claude-opus-5-5", "claude-haiku-5-5"]);
    expect(newestModels("openai", [])).toEqual(PROVIDER_INFO.openai.models);
  });

  it("labels the built-in models the same way as looked-up ones", () => {
    for (const provider of ["openai", "anthropic", "google", "xai"] as const) {
      expect(newestModels(provider, ids(PROVIDER_INFO[provider].models))).toEqual(PROVIDER_INFO[provider].models);
    }
  });

  it("moves the free lines up and leaves the catch-all alone", () => {
    expect(newestFreeModels(["google/gemma-5-40b-it:free", "google/gemma-4-31b-it:free", "nvidia/nemotron-4-super-vl:free", "nvidia/nemotron-5-ultra:free"])).toEqual([
      "google/gemma-5-40b-it:free",
      "nvidia/nemotron-4-super-vl:free",
      "openrouter/free",
    ]);
    expect(newestFreeModels([])).toEqual([...DEFAULT_ASSISTANT_MODELS]);
  });
});

describe("looking models up", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("asks once per key, then again when the list is stale", async () => {
    const fetchMock = vi.fn(async () => Response.json({ models: [{ name: "models/gemini-4-flash" }] }));
    vi.stubGlobal("fetch", fetchMock);
    expect((await latestModels("google", "key-a"))[0].id).toBe("gemini-4-flash");
    await latestModels("google", "key-a");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await latestModels("google", "key-b");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(7 * 60 * 60 * 1000);
    await latestModels("google", "key-a");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("falls back to the built-in models on failure and retries within minutes", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 503 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await latestModels("xai", "key-c")).toEqual(PROVIDER_INFO.xai.models);
    vi.advanceTimersByTime(6 * 60 * 1000);
    fetchMock.mockResolvedValue(Response.json({ data: [{ id: "grok-5" }] }));
    expect((await latestModels("xai", "key-c"))[0].id).toBe("grok-5");
  });

  it("uses an OPENROUTER_MODELS override as written, and only free models that can call tools", async () => {
    const fetchMock = vi.fn(async () => Response.json({ data: [{ id: "google/gemma-6-31b-it:free", supported_parameters: [] }, { id: "google/gemma-5-31b-it:free", supported_parameters: ["tools"] }] }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("OPENROUTER_MODELS", "a/one:free");
    expect(await latestFreeModels()).toEqual(["a/one:free"]);
    expect(fetchMock).not.toHaveBeenCalled();
    vi.stubEnv("OPENROUTER_MODELS", "");
    expect((await latestFreeModels())[0]).toBe("google/gemma-5-31b-it:free");
  });
});
