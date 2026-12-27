import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { OWN_KEY_PROVIDERS, PROVIDER_INFO, type OwnKeyProvider } from "@/lib/assistant/providers";
import { AssistantModelPicker } from "./assistant-model-picker";

const withKeys = (...providers: OwnKeyProvider[]) => providers.map((provider) => ({ provider, models: PROVIDER_INFO[provider].models }));
const option = (name: string) => screen.getByRole("option", { name }) as HTMLOptionElement;

describe("AssistantModelPicker", () => {
  it("names every provider when none is connected", () => {
    render(<AssistantModelPicker choice={{ provider: "free" }} connected={[]} disabled={false} onChange={() => {}} />);
    expect(screen.getByRole("link", { name: "Connect ChatGPT, Claude, Gemini or Grok" }).getAttribute("href")).toBe("/account#ai-keys");
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("offers connected models and shows the rest as not connected", () => {
    const onChange = vi.fn();
    render(<AssistantModelPicker choice={{ provider: "free" }} connected={[{ provider: "xai", models: [{ family: "grok", id: "grok-9", label: "Grok 9" }] }]} disabled={false} onChange={onChange} />);
    expect(option("Grok 9").disabled).toBe(false);
    for (const name of ["ChatGPT", "Claude", "Gemini"]) expect(option(`${name} (not connected)`).disabled).toBe(true);
    expect(screen.queryByRole("option", { name: "Grok (not connected)" })).toBeNull();
    expect(screen.getByRole("link", { name: "Connect more" }).getAttribute("href")).toBe("/account#ai-keys");
    fireEvent.change(screen.getByRole("combobox", { name: "Answer with" }), { target: { value: "xai:grok" } });
    expect(onChange).toHaveBeenCalledWith("xai:grok");
  });

  it("switches to managing keys once everything is connected", () => {
    render(<AssistantModelPicker choice={{ provider: "free" }} connected={withKeys(...OWN_KEY_PROVIDERS)} disabled={false} onChange={() => {}} />);
    expect(screen.getByRole("link", { name: "Manage keys" })).toBeTruthy();
    expect(screen.queryByRole("option", { name: /not connected/ })).toBeNull();
  });
});
