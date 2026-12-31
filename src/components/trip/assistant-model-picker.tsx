import { ChevronDown, KeyRound, Plus } from "lucide-react";
import Link from "next/link";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { choiceValue, OWN_KEY_PROVIDERS, PROVIDER_INFO, type AssistantChoice, type ConnectedProvider } from "@/lib/assistant/providers";

type Props = {
  choice: AssistantChoice;
  connected: ConnectedProvider[];
  disabled: boolean;
  onChange: (value: string) => void;
};

const orList = new Intl.ListFormat("en-GB", { type: "disjunction" });

function choiceLabel(choice: AssistantChoice, connected: ConnectedProvider[]) {
  if (choice.provider === "free") return "Free models";
  const models = connected.find(({ provider }) => provider === choice.provider)?.models;
  return models?.find(({ family }) => family === choice.model)?.label ?? PROVIDER_INFO[choice.provider].name;
}

/** Picks who answers. One link at the bottom names the providers that could still be connected. */
export function AssistantModelPicker({ choice, connected, disabled, onChange }: Props) {
  if (!connected.length) {
    return (
      <div className="assistant-provider">
        <Link href="/account#ai-keys">Connect ChatGPT, Claude, Gemini or Grok</Link>
      </div>
    );
  }

  const missing = OWN_KEY_PROVIDERS.filter((provider) => !connected.some((item) => item.provider === provider));
  const current = choiceLabel(choice, connected);
  return (
    <div className="assistant-provider">
      <DropdownMenu>
        <DropdownMenuTrigger aria-label={`Answer with: ${current}`} className="assistant-model-trigger" disabled={disabled}>
          <span>{current}</span>
          <ChevronDown aria-hidden="true" size={14} />
        </DropdownMenuTrigger>
        <DropdownMenuContent className="planner-menu assistant-model-menu" collisionPadding={12} side="top" sideOffset={8}>
          <DropdownMenuRadioGroup onValueChange={onChange} value={choiceValue(choice)}>
            <DropdownMenuRadioItem textValue="Free models" value="free">
              <span>Free models<small>No key needed</small></span>
            </DropdownMenuRadioItem>
            {connected.map(({ provider, models }) => (
              <DropdownMenuGroup aria-label={PROVIDER_INFO[provider].name} key={provider}>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>{PROVIDER_INFO[provider].name}</DropdownMenuLabel>
                {models.map((model) => (
                  <DropdownMenuRadioItem key={model.family} value={choiceValue({ provider, model: model.family })}>{model.label}</DropdownMenuRadioItem>
                ))}
              </DropdownMenuGroup>
            ))}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link href="/account#ai-keys">
              {missing.length ? <Plus aria-hidden="true" /> : <KeyRound aria-hidden="true" />}
              {missing.length ? `Connect ${orList.format(missing.map((provider) => PROVIDER_INFO[provider].name))}` : "Manage keys"}
            </Link>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
