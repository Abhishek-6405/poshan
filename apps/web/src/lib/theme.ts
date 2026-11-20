import { useSyncExternalStore } from "react";

export type ThemePreference = "light" | "dark" | "system";
export const THEME_STORAGE_KEY = "poshan-theme";
const listeners = new Set<() => void>();

function readPreference(): ThemePreference {
  try {
    const value = localStorage.getItem(THEME_STORAGE_KEY);
    return value === "light" || value === "dark" ? value : "system";
  } catch {
    return "system";
  }
}

let preference = readPreference();
let media: MediaQueryList | undefined;
let removeSystemListener: (() => void) | undefined;

function applyTheme() {
  const dark = preference === "dark" ||
    (preference === "system" && Boolean(media?.matches));
  const theme = dark ? "dark" : "light";
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  document.querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", dark ? "#121110" : "#fff7e8");
}

function synchronize() {
  removeSystemListener?.();
  removeSystemListener = undefined;
  if (preference === "system" && media) {
    media.addEventListener("change", applyTheme);
    removeSystemListener = () => media?.removeEventListener("change", applyTheme);
  }
  applyTheme();
  listeners.forEach((listener) => listener());
}

export function initializeTheme(): () => void {
  media = window.matchMedia("(prefers-color-scheme: dark)");
  synchronize();
  const onStorage = (event: StorageEvent) => {
    if (event.key === THEME_STORAGE_KEY || event.key === null) {
      preference = readPreference();
      synchronize();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    removeSystemListener?.();
    removeSystemListener = undefined;
    window.removeEventListener("storage", onStorage);
  };
}

export function setThemePreference(value: ThemePreference) {
  preference = value;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, value);
  } catch {
    // Keep the selected theme for this session when storage is unavailable.
  }
  synchronize();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useThemePreference(): ThemePreference {
  return useSyncExternalStore(subscribe, () => preference, () => "system");
}
