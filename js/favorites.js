import { isValidLatLng, toFiniteNumber } from "./utils.js";
import { readJson, writeJson } from "./storage.js";

const STORAGE_KEY = "evrc.favorites";
const MAX_LABEL = 240;
export const MAX_FAVORITES = 50;

function makeId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function cleanText(value, fallback = "", max = MAX_LABEL) {
  const text = String(value == null ? "" : value).trim().replace(/\s+/g, " ");
  return (text || fallback).slice(0, max);
}

function coordKey(lat, lng) {
  return `${Number(lat).toFixed(5)},${Number(lng).toFixed(5)}`;
}

function load() {
  const parsed = readJson(STORAGE_KEY, []);
  return Array.isArray(parsed) ? parsed : [];
}

function save(list) {
  return writeJson(STORAGE_KEY, list);
}

export function shortLabel(label) {
  const text = cleanText(label);
  if (!text) return "Destino";
  return text.split(",")[0].trim() || text;
}

export function sanitizeFavorite(raw) {
  if (!raw || typeof raw !== "object") return null;
  if (!isValidLatLng(raw.lat, raw.lng)) return null;

  const lat = Number(raw.lat);
  const lng = Number(raw.lng);
  const label = cleanText(raw.label || raw.name, "Destino");
  const name = cleanText(raw.name || shortLabel(label), "Destino", 80);
  const createdAt = toFiniteNumber(raw.createdAt, 0);

  return {
    id: cleanText(raw.id, `fav-${coordKey(lat, lng)}`, 80),
    name,
    label,
    lat,
    lng,
    createdAt: createdAt > 0 ? createdAt : 0,
  };
}

export function getFavorites() {
  const out = [];
  const seenIds = new Set();
  const seenCoords = new Set();

  for (const raw of load()) {
    const favorite = sanitizeFavorite(raw);
    if (!favorite) continue;

    const coords = coordKey(favorite.lat, favorite.lng);
    if (seenIds.has(favorite.id) || seenCoords.has(coords)) continue;

    seenIds.add(favorite.id);
    seenCoords.add(coords);
    out.push(favorite);
  }

  return out.slice(0, MAX_FAVORITES);
}

export function addFavorite({ name, label, lat, lng } = {}) {
  if (!isValidLatLng(lat, lng)) {
    return { favorite: null, duplicate: false, error: "invalid" };
  }

  const list = getFavorites();
  const numLat = Number(lat);
  const numLng = Number(lng);
  const existing = list.find(
    (f) => Math.abs(f.lat - numLat) < 1e-5 && Math.abs(f.lng - numLng) < 1e-5
  );
  if (existing) return { favorite: existing, duplicate: true, error: null };

  if (list.length >= MAX_FAVORITES) {
    return { favorite: null, duplicate: false, error: "limit" };
  }

  const favorite = sanitizeFavorite({
    id: makeId(),
    name,
    label,
    lat: numLat,
    lng: numLng,
    createdAt: Date.now(),
  });

  if (!favorite) return { favorite: null, duplicate: false, error: "invalid" };

  const saved = save([...list, favorite]);
  return { favorite, duplicate: false, error: saved ? null : "storage" };
}

export function removeFavorite(id) {
  return save(getFavorites().filter((f) => f.id !== id));
}
