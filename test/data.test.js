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

globalThis.localStorage = memoryStorage();

import {
  APP_NAME,
  DATA_KEYS,
  DATA_VERSION,
  sanitizeBackupData,
  exportData,
  importData,
  summarizeBackup,
  describeBackup,
  clearAllData,
  storageUsageBytes,
} from "../js/data.js";

beforeEach(() => {
  globalThis.localStorage.clear();
});

test("sanitizeBackupData mantém só chaves conhecidas e válidas", () => {
  const { data, skipped } = sanitizeBackupData({
    "evrc.prefs": { carId: "model-3", desconhecida: true },
    "evrc.favorites": [{ id: "1", lat: 1, lng: 2 }],
    "evrc.trips": [{ id: "t", label: "Casa", distanceKm: -5 }],
    "evrc.mapView": { lat: 200, lng: 0, zoom: 50 },
    "evrc.lastRoute": { lat: 200, lng: 0, label: "Inválida" },
    "evrc.theme": "neon",
    "evrc.alerts": "nope",
    desconhecida: { x: 1 },
  });

  assert.equal(data["evrc.prefs"].carId, "model-3");
  assert.equal("desconhecida" in data["evrc.prefs"], false);
  assert.equal(data["evrc.favorites"].length, 1);
  assert.equal(data["evrc.trips"][0].distanceKm, 0);
  assert.equal("evrc.mapView" in data, false);
  assert.equal("evrc.lastRoute" in data, false);
  assert.equal("evrc.theme" in data, false);
  assert.ok(skipped.includes("evrc.mapView"));
  assert.ok(skipped.includes("evrc.lastRoute"));
  assert.ok(skipped.includes("evrc.theme"));
  assert.ok(skipped.includes("evrc.alerts"));
  assert.equal("desconhecida" in data, false);
});

test("sanitizeBackupData normaliza mapa, tema e listas vazias", () => {
  const { data } = sanitizeBackupData({
    "evrc.mapView": { lat: "-23.5", lng: "-46.6", zoom: 99 },
    "evrc.theme": "light",
    "evrc.recent": [],
  });

  assert.deepEqual(data["evrc.mapView"], { lat: -23.5, lng: -46.6, zoom: 19 });
  assert.equal(data["evrc.theme"], "light");
  assert.deepEqual(data["evrc.recent"], []);
});

test("importData sanitiza dados e substitui quando merge=false", () => {
  localStorage.setItem("evrc.prefs", JSON.stringify({ carId: "antigo" }));

  const result = importData(
    {
      app: APP_NAME,
      version: DATA_VERSION,
      data: {
        "evrc.prefs": { carId: "model-3", desconhecida: true },
        "evrc.favorites": [{ id: "f", lat: 1, lng: 2, label: "Casa" }],
        "evrc.trips": [{ id: "t", label: "Viagem", distanceKm: 10 }],
        "evrc.theme": "light",
      },
    },
    { merge: false }
  );

  assert.equal(result.ok, true);
  assert.equal(result.count, 4);
  assert.equal(JSON.parse(localStorage.getItem("evrc.prefs")).carId, "model-3");
  assert.equal(JSON.parse(localStorage.getItem("evrc.prefs")).desconhecida, undefined);
  assert.equal(JSON.parse(localStorage.getItem("evrc.favorites"))[0].name, "Casa");
  assert.equal(JSON.parse(localStorage.getItem("evrc.trips"))[0].label, "Viagem");
  assert.equal(localStorage.getItem("evrc.theme"), '"light"');
});

test("importData replace limpa o mudo de alertas", () => {
  localStorage.setItem("evrc.alertMute", JSON.stringify({ until: Date.now() + 60000 }));

  const result = importData(
    {
      app: APP_NAME,
      version: DATA_VERSION,
      data: { "evrc.theme": "light" },
    },
    { merge: false }
  );

  assert.equal(result.ok, true);
  assert.equal(localStorage.getItem("evrc.alertMute"), null);
});

test("importData não apaga dados quando só há chaves inválidas", () => {
  localStorage.setItem("evrc.prefs", JSON.stringify({ carId: "antigo" }));

  const result = importData(
    {
      app: APP_NAME,
      version: DATA_VERSION,
      data: { "evrc.prefs": "nope", "evrc.favorites": [{ id: "x" }] },
    },
    { merge: false }
  );

  assert.equal(result.ok, false);
  assert.equal(JSON.parse(localStorage.getItem("evrc.prefs")).carId, "antigo");
});

test("sanitizeBackupData aceita tema automático", () => {
  const { data, skipped } = sanitizeBackupData({
    "evrc.theme": "auto",
    "evrc.lastRoute": { lat: -23.5, lng: -46.6, label: "Casa" },
  });

  assert.equal(data["evrc.theme"], "auto");
  assert.equal(data["evrc.lastRoute"].label, "Casa");
  assert.deepEqual(skipped, []);
});

test("exportData inclui tema e describeBackup mostra o rótulo", () => {
  localStorage.setItem("evrc.theme", JSON.stringify("dark"));
  localStorage.setItem(
    "evrc.lastRoute",
    JSON.stringify({ lat: -23.5, lng: -46.6, label: "Casa", savedAt: 1 })
  );
  const payload = exportData();

  assert.ok(DATA_KEYS.includes("evrc.theme"));
  assert.ok(DATA_KEYS.includes("evrc.lastRoute"));
  assert.equal(payload.data["evrc.theme"], "dark");
  assert.equal(payload.data["evrc.lastRoute"].label, "Casa");

  const summary = summarizeBackup(payload);
  assert.ok(describeBackup(summary).includes("tema"));
  assert.ok(describeBackup(summary).includes("última rota"));
  assert.ok(describeBackup(summary).includes(`versão ${DATA_VERSION}`));
});

test("exportData descarta valores validos em JSON mas invalidos no schema", () => {
  localStorage.setItem("evrc.theme", JSON.stringify("neon"));
  localStorage.setItem("evrc.mapView", JSON.stringify({ lat: 0, lng: 0, zoom: 99 }));
  localStorage.setItem("evrc.favorites", JSON.stringify([{ id: "x" }]));
  localStorage.setItem("evrc.prefs", JSON.stringify({ carId: "model-3", desconhecida: true }));

  const payload = exportData();
  assert.equal("evrc.theme" in payload.data, false);
  assert.equal(payload.data["evrc.mapView"].zoom, 19);
  assert.equal("evrc.favorites" in payload.data, false);
  assert.equal(payload.data["evrc.prefs"].carId, "model-3");
  assert.equal("desconhecida" in payload.data["evrc.prefs"], false);
});

test("clearAllData e storageUsageBytes consideram o tema", () => {
  localStorage.setItem("evrc.theme", JSON.stringify("light"));
  localStorage.setItem(
    "evrc.lastRoute",
    JSON.stringify({ lat: -23.5, lng: -46.6, label: "Casa" })
  );
  assert.ok(storageUsageBytes() > 0);

  clearAllData();
  assert.equal(localStorage.getItem("evrc.theme"), null);
  assert.equal(localStorage.getItem("evrc.lastRoute"), null);
  assert.equal(storageUsageBytes(), 0);
});
