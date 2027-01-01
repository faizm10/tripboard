import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ThemeMenu } from "@/components/site/theme-menu";
import { listenForThemeChanges, THEME_COLORS, THEME_INIT_SCRIPT, THEME_STORAGE_KEY } from "@/lib/color-theme";

const systemPreference = new EventTarget();
let systemDark = true;
let stopListening: (() => void) | undefined;

beforeEach(() => {
  systemDark = true;
  const stored = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  });
  vi.stubGlobal("matchMedia", () => ({
    matches: systemDark,
    addEventListener: systemPreference.addEventListener.bind(systemPreference),
    removeEventListener: systemPreference.removeEventListener.bind(systemPreference),
  }));
});

afterEach(() => {
  cleanup();
  stopListening?.();
  stopListening = undefined;
  document.documentElement.classList.remove("light", "dark");
  delete document.documentElement.dataset.themePreference;
  document.querySelector('meta[name="theme-color"]')?.remove();
  vi.unstubAllGlobals();
});

function changeSystemTheme(dark: boolean) {
  systemDark = dark;
  act(() => { systemPreference.dispatchEvent(new Event("change")); });
}

describe("Appearance", () => {
  it("applies a saved theme before hydration even when the system preference differs", () => {
    const meta = document.createElement("meta");
    meta.name = "theme-color";
    document.head.append(meta);
    localStorage.setItem(THEME_STORAGE_KEY, "light");

    new Function(THEME_INIT_SCRIPT)();

    expect(document.documentElement).toHaveClass("light");
    expect(document.documentElement).toHaveAttribute("data-theme-preference", "light");
    expect(meta.content).toBe(THEME_COLORS.light);
  });

  it("follows system changes until a user chooses an explicit theme", async () => {
    new Function(THEME_INIT_SCRIPT)();
    stopListening = listenForThemeChanges();
    expect(document.documentElement).toHaveClass("dark");
    changeSystemTheme(false);
    expect(document.documentElement).toHaveClass("light");

    render(<ThemeMenu />);
    fireEvent.keyDown(screen.getByRole("button", { name: "Appearance" }), { key: "Enter" });
    expect(screen.getByRole("menuitemradio", { name: "System" })).toBeChecked();
    await act(async () => { fireEvent.click(screen.getByRole("menuitemradio", { name: "Dark" })); });

    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    expect(document.documentElement).toHaveClass("dark");
    changeSystemTheme(true);
    changeSystemTheme(false);
    expect(document.documentElement).toHaveClass("dark");
  });

  it("updates an open tab when its appearance preference changes elsewhere", () => {
    stopListening = listenForThemeChanges();
    window.dispatchEvent(new StorageEvent("storage", { key: THEME_STORAGE_KEY, newValue: "light" }));
    expect(document.documentElement).toHaveClass("light");
    window.dispatchEvent(new StorageEvent("storage", { key: THEME_STORAGE_KEY }));
    expect(document.documentElement).toHaveClass("dark");
  });
});
