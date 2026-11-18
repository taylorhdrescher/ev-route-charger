import { sanitizeFavorite } from "./favorites.js";
import { sanitizeTrip } from "./history.js";
import { sanitizeDestination } from "./session.js";
import { sanitizeAlert } from "./alerts.js";
import { sanitizePrefs as sanitizeCarPrefs } from "./car.js";
import { readJson, readText, removeKey, writeJson } from "./storage.js";

export const APP_NAME = "ev-route-charger";
export const DATA_VERSION = 3;

export const DATA_KEYS = [
  "evrc.prefs",
  "evrc.favorites",
  "evrc.alerts",
  "evrc.lastRoute",
  "evrc.recent",
  "evrc.trips",
  "evrc.mapView",
  "evrc.theme",
];

export const DATA_LABELS = {
  "evrc.prefs": "preferências",
  "evrc.favorites": "favorito(s)",
  "evrc.alerts": "alerta(s)",
  "evrc.lastRoute": "última rota",
  "evrc.recent": "destino(s) recente(s)",
  "evrc.trips": "viagem(ns)",
  "evrc.mapView": "visão do mapa",
  "evrc.theme": "tema",
};

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function sanitizeList(value, sanitizer) {
  if (!Array.isArray(value)) return null;
  const clean = value.map(sanitizer).filter(Boolean);
  if (value.length > 0 && clean.length === 0) return null;
  return clean;
}

function sanitizePrefs(value) {
  return isPlainObject(value) ? sanitizeCarPrefs(value) : null;
}

function sanitizeMapView(value) {
  if (!isPlainObject(value)) return null;
  const lat = Number(value.lat);
  const lng = Number(value.lng);
  const zoom = Number(value.zoom);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(zoom)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng, zoom: Math.min(19, Math.max(1, zoom)) };
}

function sanitizeTheme(value) {
  return value === "light" || value === "dark" || value === "auto" ? value : null;
}

export function sanitizeBackupData(data) {
  const clean = {};
  const skipped = [];
  if (!isPlainObject(data)) return { data: clean, skipped };

  for (const key of DATA_KEYS) {
    if (!(key in data) || data[key] == null) continue;

    let value = null;
    switch (key) {
      case "evrc.prefs":
        value = sanitizePrefs(data[key]);
        break;
      case "evrc.favorites":
        value = sanitizeList(data[key], sanitizeFavorite);
        break;
      case "evrc.alerts":
        value = sanitizeList(data[key], sanitizeAlert);
        break;
      case "evrc.lastRoute":
        value = sanitizeDestination(data[key]);
        break;
      case "evrc.recent":
        value = sanitizeList(data[key], sanitizeDestination);
        break;
      case "evrc.trips":
        value = sanitizeList(data[key], sanitizeTrip);
        break;
      case "evrc.mapView":
        value = sanitizeMapView(data[key]);
        break;
      case "evrc.theme":
        value = sanitizeTheme(data[key]);
        break;
      default:
        break;
    }

    if (value == null) {
      skipped.push(key);
      continue;
    }
    clean[key] = value;
  }

  return { data: clean, skipped };
}

export function exportData() {
  const raw = {};

  for (const key of DATA_KEYS) {
    const value = readJson(key, null);
    if (value == null) continue;
    raw[key] = value;
  }

  const { data } = sanitizeBackupData(raw);

  return {
    app: APP_NAME,
    version: DATA_VERSION,
    exportedAt: Date.now(),
    data,
  };
}

export function importData(payload, { merge = true } = {}) {
  if (!payload || typeof payload !== "object" || !payload.data || typeof payload.data !== "object") {
    return { ok: false, count: 0, error: "Arquivo inválido: falta o bloco 'data'." };
  }

  if (payload.app !== APP_NAME) {
    return { ok: false, count: 0, error: "Backup de outro aplicativo." };
  }

  const version = Number(payload.version) || 1;
  if (version > DATA_VERSION) {
    return {
      ok: false,
      count: 0,
      error: "Backup criado por uma versão mais nova do app. Atualize e tente de novo.",
    };
  }

  const { data, skipped } = sanitizeBackupData(payload.data);
  if (!Object.keys(data).length) {
    return {
      ok: false,
      count: 0,
      skipped,
      error: "Nenhum dado reconhecido no arquivo.",
    };
  }

  if (!merge) {
    if (!clearAllData()) {
      return {
        ok: false,
        count: 0,
        skipped,
        error: "Não foi possível limpar os dados antigos neste navegador.",
      };
    }
  }

  let count = 0;

  for (const key of DATA_KEYS) {
    if (!(key in data)) continue;
    if (writeJson(key, data[key])) count += 1;
  }

  return {
    ok: count > 0,
    count,
    version,
    skipped,
    error: count ? null : "Nenhum dado reconhecido no arquivo.",
  };
}

export function summarizeBackup(payload) {
  if (!payload || typeof payload !== "object" || !payload.data || typeof payload.data !== "object") {
    return null;
  }

  const counts = {};
  let total = 0;

  for (const key of DATA_KEYS) {
    if (!(key in payload.data) || payload.data[key] == null) continue;
    const value = payload.data[key];
    const size = Array.isArray(value) ? value.length : 1;
    counts[key] = size;
    total += size;
  }

  return {
    app: payload.app || "",
    version: Number(payload.version) || 1,
    exportedAt: Number(payload.exportedAt) || 0,
    counts,
    total,
  };
}

export function describeBackup(summary) {
  if (!summary) return "Backup inválido.";

  const parts = [];
  for (const key of DATA_KEYS) {
    const count = summary.counts[key];
    if (!count) continue;
    const single = key === "evrc.prefs" || key === "evrc.mapView" || key === "evrc.theme" || key === "evrc.lastRoute";
    parts.push(single ? DATA_LABELS[key] : `${count} ${DATA_LABELS[key]}`);
  }

  return `${parts.join(", ") || "sem dados"} · versão ${summary.version}`;
}

export function clearAllData() {
  let ok = true;
  for (const key of [...DATA_KEYS, "evrc.alertMute"]) {
    if (!removeKey(key)) ok = false;
  }
  return ok;
}

export function storageUsageBytes() {
  let total = 0;

  for (const key of [...DATA_KEYS, "evrc.alertMute"]) {
    const raw = readText(key, "");
    if (raw) total += (key.length + raw.length) * 2;
  }

  return total;
}
