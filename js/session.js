import { isValidLatLng, toFiniteNumber } from "./utils.js";
import { readJson, removeKey, writeJson } from "./storage.js";

const KEY = "evrc.lastRoute";
const RECENT_KEY = "evrc.recent";
const RECENT_MAX = 5;
const MAX_LABEL = 240;

function cleanText(value, fallback = "", max = MAX_LABEL) {
  const text = String(value == null ? "" : value).trim().replace(/\s+/g, " ");
  return (text || fallback).slice(0, max);
}

export function sanitizeDestination(dest) {
  if (!dest || typeof dest !== "object") return null;
  if (!isValidLatLng(dest.lat, dest.lng)) return null;

  const label = cleanText(dest.label);
  if (!label) return null;

  const savedAt = toFiniteNumber(dest.savedAt, 0);

  return {
    lat: Number(dest.lat),
    lng: Number(dest.lng),
    label,
    savedAt: savedAt > 0 ? savedAt : Date.now(),
  };
}

export function saveLastDestination(destination) {
  const data = sanitizeDestination(destination);
  if (!data) return false;
  return writeJson(KEY, data);
}

export function getLastDestination() {
  return sanitizeDestination(readJson(KEY, null));
}

export function clearLastDestination() {
  return removeKey(KEY);
}

export function getRecentDestinations() {
  const parsed = readJson(RECENT_KEY, []);
  if (!Array.isArray(parsed)) return [];

  const out = [];
  for (const raw of parsed) {
    const dest = sanitizeDestination(raw);
    if (!dest) continue;
    if (out.some((d) => Math.abs(d.lat - dest.lat) < 1e-5 && Math.abs(d.lng - dest.lng) < 1e-5)) {
      continue;
    }
    out.push(dest);
    if (out.length >= RECENT_MAX) break;
  }

  return out;
}

export function addRecentDestination(destination) {
  const entry = sanitizeDestination(destination);
  if (!entry) return getRecentDestinations();

  const list = getRecentDestinations().filter(
    (d) => !(Math.abs(d.lat - entry.lat) < 1e-5 && Math.abs(d.lng - entry.lng) < 1e-5)
  );
  list.unshift(entry);
  const trimmed = list.slice(0, RECENT_MAX);

  if (!writeJson(RECENT_KEY, trimmed)) return getRecentDestinations();
  return trimmed;
}

export function clearRecentDestinations() {
  return removeKey(RECENT_KEY);
}
