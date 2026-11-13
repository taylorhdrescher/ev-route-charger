import { readJson, readText, writeJson } from "./storage.js";

export const THEME_KEY = "evrc.theme";
export const THEME_PREFS = ["dark", "light", "auto"];

export function normalizeTheme(value) {
  return THEME_PREFS.includes(value) ? value : "dark";
}

export function readTheme(storage) {
  const legacy = readText(THEME_KEY, "", storage);
  if (THEME_PREFS.includes(legacy)) {
    writeJson(THEME_KEY, legacy, storage);
    return legacy;
  }
  return normalizeTheme(readJson(THEME_KEY, "dark", storage));
}

export function saveTheme(theme, storage) {
  const normalized = normalizeTheme(theme);
  writeJson(THEME_KEY, normalized, storage);
  return normalized;
}
