import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { OWN_KEY_PROVIDERS, PROVIDER_INFO, type OwnKeyProvider } from "@/lib/assistant/providers";
import { AssistantModelPicker } from "./assistant-model-picker";

const withKeys = (...providers: OwnKeyProvider[]) => providers.map((provider) => ({ provider, models: PROVIDER_INFO[provider].models }));
const openMenu = () => fireEvent.keyDown(screen.getByRole("button", { name: /^Answer with/ }), { key: "Enter" });

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView ??= () => {};
});
afterEach(cleanup);

describe("AssistantModelPicker", () => {
  it("names every provider when none is connected", () => {
    render(<AssistantModelPicker choice={{ provider: "free" }} connected={[]} disabled={false} onChange={() => {}} />);
    expect(screen.getByRole("link", { name: "Connect ChatGPT, Claude, Gemini or Grok" }).getAttribute("href")).toBe("/account#ai-keys");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("offers connected models and one link for the rest", () => {
    const onChange = vi.fn();
    render(<AssistantModelPicker choice={{ provider: "free" }} connected={[{ provider: "xai", models: [{ family: "grok", id: "grok-9", label: "Grok 9" }] }]} disabled={false} onChange={onChange} />);
    openMenu();
    expect(screen.getAllByRole("menuitemradio")).toHaveLength(2);
    expect(screen.getByRole("menuitem", { name: "Connect ChatGPT, Claude or Gemini" }).getAttribute("href")).toBe("/account#ai-keys");
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Grok 9" }));
    expect(onChange).toHaveBeenCalledWith("xai:grok");
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("shows the current model on the button and checks it in the menu", () => {
    render(<AssistantModelPicker choice={{ provider: "openai", model: "sol" }} connected={withKeys("openai", "google")} disabled={false} onChange={() => {}} />);
    const { label } = PROVIDER_INFO.openai.models.find((model) => model.family === "sol")!;
    expect(screen.getByRole("button", { name: `Answer with: ${label}` })).toBeTruthy();
    openMenu();
    expect(screen.getAllByRole("menuitemradio", { checked: true }).map((item) => item.textContent)).toEqual([label]);
  });

  it("switches to managing keys once everything is connected", () => {
    render(<AssistantModelPicker choice={{ provider: "free" }} connected={withKeys(...OWN_KEY_PROVIDERS)} disabled={false} onChange={() => {}} />);
    openMenu();
    expect(screen.getByRole("menuitem", { name: "Manage keys" })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: /^Connect/ })).toBeNull();
  });
});
