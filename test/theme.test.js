import test from "node:test";
import assert from "node:assert/strict";
import { THEME_KEY, THEME_PREFS, normalizeTheme, readTheme, saveTheme } from "../js/theme.js";

function memoryStorage() {
  const store = new Map();
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
    clear: () => store.clear(),
  };
}

function brokenStorage() {
  return {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("quota");
    },
  };
}

test("normalizeTheme aceita apenas preferencias conhecidas", () => {
  assert.deepEqual(THEME_PREFS, ["dark", "light", "auto"]);
  assert.equal(normalizeTheme("light"), "light");
  assert.equal(normalizeTheme("auto"), "auto");
  assert.equal(normalizeTheme("neon"), "dark");
  assert.equal(normalizeTheme(null), "dark");
});

test("readTheme usa dark por padrao e le JSON salvo", () => {
  const storage = memoryStorage();
  assert.equal(readTheme(storage), "dark");

  storage.setItem(THEME_KEY, JSON.stringify("light"));
  assert.equal(readTheme(storage), "light");
  assert.equal(storage.getItem(THEME_KEY), '"light"');

  storage.setItem(THEME_KEY, "{invalido");
  assert.equal(readTheme(storage), "dark");
});

test("readTheme migra valor legado em texto puro para JSON", () => {
  const storage = memoryStorage();
  storage.setItem(THEME_KEY, "light");

  assert.equal(readTheme(storage), "light");
  assert.equal(storage.getItem(THEME_KEY), '"light"');
  assert.equal(readTheme(storage), "light");
});

test("saveTheme grava JSON normalizado", () => {
  const storage = memoryStorage();
  assert.equal(saveTheme("auto", storage), "auto");
  assert.equal(storage.getItem(THEME_KEY), '"auto"');

  assert.equal(saveTheme("neon", storage), "dark");
  assert.equal(storage.getItem(THEME_KEY), '"dark"');
});

test("readTheme e saveTheme toleram storage bloqueado", () => {
  const storage = brokenStorage();
  assert.equal(readTheme(storage), "dark");
  assert.equal(saveTheme("light", storage), "light");
});
