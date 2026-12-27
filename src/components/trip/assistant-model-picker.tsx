import { KeyRound } from "lucide-react";
import Link from "next/link";
import { choiceValue, OWN_KEY_PROVIDERS, PROVIDER_INFO, type AssistantChoice, type ConnectedProvider } from "@/lib/assistant/providers";

type Props = {
  choice: AssistantChoice;
  connected: ConnectedProvider[];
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

  const missing = OWN_KEY_PROVIDERS.filter((provider) => !connected.some((item) => item.provider === provider));
  return (
    <div className="assistant-provider">
      <label className="sr-only" htmlFor="assistant-provider">Answer with</label>
      <select disabled={disabled} id="assistant-provider" onChange={(event) => onChange(event.target.value)} value={choiceValue(choice)}>
        <option value="free">Free models</option>
        {connected.map(({ provider, models }) => (
          <optgroup key={provider} label={PROVIDER_INFO[provider].name}>
            {models.map((model) => (
              <option key={model.family} value={choiceValue({ provider, model: model.family })}>{model.label}</option>
            ))}
          </optgroup>
        ))}
        {missing.map((provider) => (
          <option disabled key={provider} value={provider}>{PROVIDER_INFO[provider].name} (not connected)</option>
        ))}
      </select>
      {missing.length ? (
        <Link href="/account#ai-keys">Connect more</Link>
      ) : (
        <Link aria-label="Manage keys" className="assistant-keys" href="/account#ai-keys" title="Manage keys"><KeyRound aria-hidden="true" size={14} /></Link>
      )}
    </div>
  );
}
