import { createHash } from "node:crypto";
import { assistantModels, DEFAULT_ASSISTANT_MODELS } from "@/lib/assistant/models";
import { modelListRequest } from "@/lib/assistant/own-key-model";
import { PROVIDER_INFO, type OwnKeyProvider, type ProviderModel } from "@/lib/assistant/providers";

/**
 * How each provider names a line of models, and how to label one. Patterns match whole ids, so
 * previews, dated snapshots and special editions ("-pro", "-lite", "-cyber") are never picked up.
 */
const NAMING: Record<OwnKeyProvider, { pattern: (family: string) => RegExp; label: (family: string, version: string) => string }> = {
  openai: { pattern: (family) => new RegExp(`^gpt-(\\d+(?:\\.\\d+)?)-${family}$`), label: (family, version) => `GPT-${version} ${family}` },
  anthropic: { pattern: (family) => new RegExp(`^claude-${family}-(\\d{1,2}(?:-\\d{1,2})?)$`), label: (family, version) => `Claude ${family} ${version}` },
  google: { pattern: (family) => new RegExp(`^gemini-(\\d+(?:\\.\\d+)?)-${family}$`), label: (family, version) => `Gemini ${version} ${family}` },
  // One digit after the dot: xAI's grok-4.20 is an older model than grok-4.7, not a newer one.
  xai: { pattern: () => /^grok-(\d+(?:\.\d)?)$/, label: (_family, version) => `Grok ${version}` },
};

function compareVersions(a: string, b: string) {
  const [majorA, minorA = 0] = a.split(".").map(Number);
  const [majorB, minorB = 0] = b.split(".").map(Number);
  return majorA - majorB || minorA - minorB;
}

/** The highest version among ids matching the pattern, whose first group is the version. */
function newestMatch(ids: readonly string[], pattern: RegExp) {
  return ids
    .flatMap((id) => {
      const version = pattern.exec(id)?.[1].replace("-", ".");
      return version ? [{ id, version }] : [];
    })
    .sort((a, b) => compareVersions(b.version, a.version))[0];
}

/** Moves each model line to the newest version in `ids`, keeping the built-in one when a line isn't listed. */
export function newestModels(provider: OwnKeyProvider, ids: readonly string[]): ProviderModel[] {
  const { pattern, label } = NAMING[provider];
  return PROVIDER_INFO[provider].models.map((model) => {
    const newest = newestMatch(ids, pattern(model.family));
    if (!newest) return model;
    const name = model.family[0].toUpperCase() + model.family.slice(1);
    return { family: model.family, id: newest.id, label: label(name, newest.version) };
  });
}

/** The free lines that can move up a version. Anything else in the default list stays as written. */
const FREE_LINES = [/^google\/gemma-(\d+(?:\.\d+)?)-\d+b-it:free$/, /^nvidia\/nemotron-(\d+(?:\.\d+)?)-super-vl:free$/];

export function newestFreeModels(ids: readonly string[]): string[] {
  return DEFAULT_ASSISTANT_MODELS.map((model) => {
    const line = FREE_LINES.find((pattern) => pattern.test(model));
    return (line && newestMatch(ids, line)?.id) ?? model;
  });
}

const FRESH_MS = 6 * 60 * 60 * 1000;
const RETRY_MS = 5 * 60 * 1000;
const MAX_CACHED = 500;
const cache = new Map<string, { expires: number; ids: Promise<string[]> }>();

/** Remembers a model list for a few hours. A failed lookup counts as empty and is retried sooner. */
function cachedIds(key: string, load: () => Promise<string[]>) {
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.ids;
  if (cache.size >= MAX_CACHED) cache.clear();
  const entry = {
    expires: Date.now() + FRESH_MS,
    ids: load().catch(() => {
      entry.expires = Date.now() + RETRY_MS;
      return [] as string[];
    }),
  };
  cache.set(key, entry);
  return entry.ids;
}

async function fetchList(url: string, headers?: Record<string, string>) {
  const response = await fetch(url, { headers, cache: "no-store", signal: AbortSignal.timeout(3_000) });
  if (!response.ok) throw new Error(`Model list answered ${response.status}`);
  return response.json();
}

/** The newest models this key can use, asked from the provider itself. */
export async function latestModels(provider: OwnKeyProvider, apiKey: string) {
  const ids = await cachedIds(`${provider}:${createHash("sha256").update(apiKey).digest("hex")}`, async () => {
    const { url, headers } = modelListRequest[provider](apiKey);
    const body = (await fetchList(url, headers)) as { data?: { id: string }[]; models?: { name: string }[] };
    // Google lists { models: [{ name: "models/gemini-..." }] }; the others use { data: [{ id }] }.
    return body.data?.map((model) => model.id) ?? body.models?.map((model) => model.name.replace(/^models\//, "")) ?? [];
  });
  return newestModels(provider, ids);
}

/** The free fallback chain on its newest versions. An OPENROUTER_MODELS override is used exactly as set. */
export async function latestFreeModels() {
  if (process.env.OPENROUTER_MODELS?.trim()) return assistantModels();
  const ids = await cachedIds("free", async () => {
    const body = (await fetchList("https://openrouter.ai/api/v1/models")) as { data: { id: string; supported_parameters?: string[] }[] };
    return body.data.filter((model) => model.supported_parameters?.includes("tools")).map((model) => model.id);
  });
  return newestFreeModels(ids);
}
