import Link from "next/link";
import { choiceValue, OWN_KEY_PROVIDERS, PROVIDER_INFO, type AssistantChoice, type OwnKeyProvider } from "@/lib/assistant/providers";

type Props = {
  choice: AssistantChoice;
  connected: OwnKeyProvider[];
  disabled: boolean;
  onChange: (value: string) => void;
};

/** Picks who answers. Providers without a key stay visible, so people can see what else they could connect. */
export function AssistantModelPicker({ choice, connected, disabled, onChange }: Props) {
  if (!connected.length) {
    return (
      <div className="assistant-provider">
        <Link href="/account#ai-keys">Connect ChatGPT, Claude, Gemini or Grok</Link>
      </div>
    );
  }

  const missing = OWN_KEY_PROVIDERS.filter((provider) => !connected.includes(provider));
  return (
    <div className="assistant-provider">
      <label htmlFor="assistant-provider">Answer with</label>
      <select disabled={disabled} id="assistant-provider" onChange={(event) => onChange(event.target.value)} value={choiceValue(choice)}>
        <option value="free">Free models</option>
        {connected.map((provider) => (
          <optgroup key={provider} label={PROVIDER_INFO[provider].name}>
            {PROVIDER_INFO[provider].models.map((model) => (
              <option key={model.id} value={choiceValue({ provider, model: model.id })}>{model.label}</option>
            ))}
          </optgroup>
        ))}
        {missing.map((provider) => (
          <option disabled key={provider} value={provider}>{PROVIDER_INFO[provider].name} (not connected)</option>
        ))}
      </select>
      <Link href="/account#ai-keys">{missing.length ? "Connect more" : "Manage keys"}</Link>
    </div>
  );
}
