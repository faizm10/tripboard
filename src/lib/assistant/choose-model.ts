import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { getApiKey } from "@/lib/assistant/api-keys";
import { latestFreeModels, latestModels } from "@/lib/assistant/latest-models";
import { ownKeyModel } from "./own-key-model";
import { PROVIDER_INFO, resolveFamily, type AssistantProvider } from "./providers";

/** Turns a choice into a model to call. `requested` is a model line; the newest version of it answers. */
export async function chooseModel(provider: AssistantProvider, requested: string | undefined, userId: string) {
  if (provider === "free") {
    const apiKey = process.env.OPENROUTER_API_KEY;
    if (!apiKey) return { error: "The trip assistant isn't set up yet. Add OPENROUTER_API_KEY.", status: 503 };
    const models = await latestFreeModels();
    const openrouter = createOpenRouter({
      apiKey,
      appName: "Tripboard",
      appUrl: "https://usetripboard.vercel.app",
    });
    // OpenRouter walks `models` in order when one is rate limited or retired.
    return { languageModel: openrouter.chat(models[0], { models }), modelId: "" };
  }
  const apiKey = await getApiKey(userId, provider);
  if (!apiKey)
    return {
      error: `Add your ${PROVIDER_INFO[provider].name} key on your account page, or switch to the free models.`,
      status: 400,
    };
  const family = resolveFamily(provider, requested);
  const modelId = (await latestModels(provider, apiKey)).find((model) => model.family === family)!.id;
  return { languageModel: ownKeyModel(provider, apiKey, modelId), modelId };
}
