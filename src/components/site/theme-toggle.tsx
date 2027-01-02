"use client";

import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";
import { getColorTheme, setColorTheme, subscribeToTheme, type ColorTheme } from "@/lib/color-theme";

const getServerTheme = (): ColorTheme => "light";

/** Switches between light and dark. Until someone uses it, Tripboard follows their device. */
export function ThemeToggle() {
  const next = useSyncExternalStore(subscribeToTheme, getColorTheme, getServerTheme) === "dark" ? "light" : "dark";
  const label = `Switch to ${next} mode`;
  // CSS picks the icon, so it is already right before the page becomes interactive.
  return (
    <button aria-label={label} className="icon-button theme-trigger" onClick={() => setColorTheme(next)} title={label} type="button">
      <Moon aria-hidden="true" className="dark:hidden" size={17} />
      <Sun aria-hidden="true" className="hidden dark:block" size={17} />
    </button>
  );
}
