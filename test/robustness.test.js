import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";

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
    removeItem: () => {
      throw new Error("blocked");
    },
    clear: () => {},
  };
}

globalThis.localStorage = memoryStorage();

import { getPrefs, savePrefs, DEFAULT_PREFS } from "../js/car.js";
import {
  APP_NAME,
  DATA_VERSION,
  exportData,
  importData,
  clearAllData,
  storageUsageBytes,
} from "../js/data.js";

beforeEach(() => {
  globalThis.localStorage = memoryStorage();
});

test("preferências não quebram com storage bloqueado", () => {
  const original = globalThis.localStorage;
  globalThis.localStorage = brokenStorage();

  try {
    assert.deepEqual(getPrefs(), DEFAULT_PREFS);
    assert.equal(savePrefs({ carId: "model-3" }), false);
  } finally {
    globalThis.localStorage = original;
  }
});

test("exportação e importação toleram storage indisponível", () => {
  const original = globalThis.localStorage;
  globalThis.localStorage = brokenStorage();

  try {
    assert.deepEqual(exportData().data, {});
    const result = importData({
      app: APP_NAME,
      version: DATA_VERSION,
      data: { "evrc.prefs": { carId: "model-3" } },
    });
    assert.equal(result.ok, false);
    assert.equal(result.count, 0);
    assert.doesNotThrow(() => clearAllData());
    assert.equal(storageUsageBytes(), 0);
  } finally {
    globalThis.localStorage = original;
  }
});

test("exportação ignora JSON corrompido em vez de exportar null", () => {
  localStorage.setItem("evrc.theme", "{quebrado");
  localStorage.setItem("evrc.favorites", JSON.stringify([]));
  const payload = exportData();

  assert.equal("evrc.theme" in payload.data, false);
  assert.deepEqual(payload.data["evrc.favorites"], []);
});
