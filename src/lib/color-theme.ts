export type ColorTheme = "light" | "dark";
/** "system" means the person hasn't chosen yet, so the device decides. */
export type ThemePreference = ColorTheme | "system";

export const THEME_STORAGE_KEY = "tripboard.color-theme";
const SYSTEM_DARK_QUERY = "(prefers-color-scheme: dark)";
export const THEME_COLORS = { light: "#ffffff", dark: "#171615" } as const;

export function parseThemePreference(value: string | null | undefined): ThemePreference {
  return value === "light" || value === "dark" ? value : "system";
}

export function getThemePreference(): ThemePreference {
  return parseThemePreference(document.documentElement.dataset.themePreference);
}

export function getColorTheme(): ColorTheme {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

function applyTheme(preference: ThemePreference) {
  const theme = preference === "system"
    ? window.matchMedia?.(SYSTEM_DARK_QUERY).matches ? "dark" : "light"
    : preference;
  const root = document.documentElement;
  root.dataset.themePreference = preference;
  root.classList.toggle("dark", theme === "dark");
  root.classList.toggle("light", theme === "light");
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLORS[theme]);
}

export function setColorTheme(theme: ColorTheme) {
  try { localStorage.setItem(THEME_STORAGE_KEY, theme); } catch { /* Keep the choice for this page. */ }
  applyTheme(theme);
}

export function subscribeToTheme(listener: () => void) {
  const observer = new MutationObserver(listener);
  observer.observe(document.documentElement, { attributeFilter: ["class", "data-theme-preference"] });
  return () => observer.disconnect();
}

export function listenForThemeChanges() {
  const media = window.matchMedia?.(SYSTEM_DARK_QUERY);
  const syncSystemTheme = () => {
    if (getThemePreference() === "system") applyTheme("system");
  };
  const syncStorage = (event: StorageEvent) => {
    if (event.key === THEME_STORAGE_KEY || event.key === null) applyTheme(parseThemePreference(event.newValue));
  };
  applyTheme(getThemePreference());
  media?.addEventListener("change", syncSystemTheme);
  window.addEventListener("storage", syncStorage);
  return () => {
    media?.removeEventListener("change", syncSystemTheme);
    window.removeEventListener("storage", syncStorage);
  };
}

// Runs before page content is parsed so a saved dark preference never paints in light mode.
export const THEME_INIT_SCRIPT = `(() => {
  let preference;
  try { preference = localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)}); } catch {}
  if (preference !== "light" && preference !== "dark") preference = "system";
  const theme = preference === "system"
    ? (window.matchMedia?.(${JSON.stringify(SYSTEM_DARK_QUERY)}).matches ? "dark" : "light")
    : preference;
  const root = document.documentElement;
  root.dataset.themePreference = preference;
  root.classList.toggle("dark", theme === "dark");
  root.classList.toggle("light", theme === "light");
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", ${JSON.stringify(THEME_COLORS)}[theme]);
})();`;
