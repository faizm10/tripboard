import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { getApiKey } from "@/lib/assistant/api-keys";
import { assistantModels } from "@/lib/assistant/models";
import { ownKeyModel } from "./own-key-model";
import { PROVIDER_INFO, type AssistantProvider } from "./providers";
export async function chooseModel(provider: AssistantProvider, modelId: string, userId: string) {
  if (provider === "free") {
    const apiKey = process.env.OPENROUTER_API_KEY;
    if (!apiKey) return { error: "The trip assistant isn't set up yet. Add OPENROUTER_API_KEY.", status: 503 };
    const models = assistantModels();
    const openrouter = createOpenRouter({
      apiKey,
      appName: "Tripboard",
      appUrl: "https://usetripboard.vercel.app",
    });
    // OpenRouter walks `models` in order when one is rate limited or retired.
    return { languageModel: openrouter.chat(models[0], { models }) };
  }
  const apiKey = await getApiKey(userId, provider);
  if (!apiKey)
    return {
      error: `Add your ${PROVIDER_INFO[provider].name} key on your account page, or switch to the free models.`,
      status: 400,
    };
  return { languageModel: ownKeyModel(provider, apiKey, modelId) };
}
