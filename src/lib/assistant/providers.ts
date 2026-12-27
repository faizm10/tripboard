/** Providers people can connect with their own API key. Safe to import from client components. */
export const OWN_KEY_PROVIDERS = ["openai", "anthropic", "google", "xai"] as const;
export type OwnKeyProvider = (typeof OWN_KEY_PROVIDERS)[number];

/** "free" is the shared OpenRouter setup that needs no key from the user. */
export const ASSISTANT_PROVIDERS = ["free", ...OWN_KEY_PROVIDERS] as const;
export type AssistantProvider = (typeof ASSISTANT_PROVIDERS)[number];

/**
 * One line of models, like Claude Opus. `family` is what gets remembered and requested, so a choice
 * moves to each new version by itself. `id` and `label` are the version in use; the ones listed here
 * are only the fallback for when a provider's own list can't be read (see latest-models.ts).
 */
export type ProviderModel = { family: string; id: string; label: string };

/** A provider the viewer has a key for, with the newest models that key can use. */
export type ConnectedProvider = { provider: OwnKeyProvider; models: ProviderModel[] };

/** The first model in each list is the default. */
export const PROVIDER_INFO: Record<OwnKeyProvider, { name: string; company: string; models: ProviderModel[]; keysUrl: string; placeholder: string }> = {
  openai: {
    name: "ChatGPT",
    company: "OpenAI",
    models: [
      { family: "terra", id: "gpt-6.1-terra", label: "GPT-6.1 Terra" },
      { family: "sol", id: "gpt-6.2-sol", label: "GPT-6.2 Sol" },
      { family: "luna", id: "gpt-6-luna", label: "GPT-6 Luna" },
    ],
    keysUrl: "https://platform.openai.com/api-keys",
    placeholder: "sk-...",
  },
  anthropic: {
    name: "Claude",
    company: "Anthropic",
    models: [
      { family: "sonnet", id: "claude-sonnet-5-6", label: "Claude Sonnet 5.6" },
      { family: "opus", id: "claude-opus-5-6", label: "Claude Opus 5.6" },
      { family: "haiku", id: "claude-haiku-5-5", label: "Claude Haiku 5.5" },
    ],
    keysUrl: "https://platform.claude.com/settings/keys",
    placeholder: "sk-ant-...",
  },
  google: {
    name: "Gemini",
    company: "Google",
    models: [
      { family: "flash", id: "gemini-3.8-flash", label: "Gemini 3.8 Flash" },
      { family: "carbon", id: "gemini-4-carbon", label: "Gemini 4 Carbon" },
    ],
    keysUrl: "https://aistudio.google.com/apikey",
    placeholder: "AIza...",
  },
  xai: {
    name: "Grok",
    company: "xAI",
    models: [
      { family: "grok", id: "grok-4.7", label: "Grok 4.7" },
    ],
    keysUrl: "https://console.x.ai",
    placeholder: "xai-...",
  },
};

export function isOwnKeyProvider(provider: string): provider is OwnKeyProvider {
  return (OWN_KEY_PROVIDERS as readonly string[]).includes(provider);
}

/** Lines a provider renamed, so choices saved under the old name still land in the right place. */
const RENAMED_FAMILIES: Record<string, string> = { argon: "carbon" };

/**
 * Only listed lines can be requested; anything else gets the provider's default. Also reads the
 * full model ids saved before choices were remembered by line, like "claude-opus-5-5".
 */
export function resolveFamily(provider: OwnKeyProvider, requested = "") {
  const { models } = PROVIDER_INFO[provider];
  const parts = requested.split("-").map((part) => RENAMED_FAMILIES[part] ?? part);
  return models.find(({ family }) => parts.includes(family))?.family ?? models[0].family;
}

/** What the chat sends with each message. `model` is a model line, only set for own-key providers. */
export type AssistantChoice = { provider: AssistantProvider; model?: string };

/** The dropdown value and remembered form of a choice, like "openai:luna". */
export function choiceValue(choice: AssistantChoice) {
  return choice.model ? `${choice.provider}:${choice.model}` : choice.provider;
}

/** Reads a remembered choice, falling back to the free models once its key is gone. */
export function parseChoice(value: string | null, connected: readonly OwnKeyProvider[] | null): AssistantChoice {
  const [provider, model] = (value ?? "").split(":");
  if (!isOwnKeyProvider(provider) || !connected?.includes(provider)) return { provider: "free" };
  return { provider, model: resolveFamily(provider, model) };
}
