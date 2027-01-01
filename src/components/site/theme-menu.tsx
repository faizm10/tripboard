"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { getThemePreference, parseThemePreference, setThemePreference, subscribeToTheme, type ThemePreference } from "@/lib/color-theme";

const options = {
  light: { label: "Light", Icon: Sun },
  dark: { label: "Dark", Icon: Moon },
  system: { label: "System", Icon: Monitor },
} as const;
const getServerPreference = (): ThemePreference => "system";

export function ThemeMenu() {
  const preference = useSyncExternalStore(subscribeToTheme, getThemePreference, getServerPreference);
  const { Icon } = options[preference];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button aria-label="Appearance" className="icon-button theme-trigger" title={`Appearance (${options[preference].label})`} type="button">
          <Icon aria-hidden="true" size={17} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="planner-menu theme-menu">
        <DropdownMenuRadioGroup aria-label="Appearance" value={preference} onValueChange={(value) => setThemePreference(parseThemePreference(value))}>
          {Object.entries(options).map(([value, { label, Icon: OptionIcon }]) => (
            <DropdownMenuRadioItem key={value} value={value}><OptionIcon aria-hidden="true" size={16} /> {label}</DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
