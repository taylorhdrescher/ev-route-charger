import { isValidLatLng, toFiniteNumber } from "./utils.js";
import { readJson, removeKey, writeJson } from "./storage.js";

const STORAGE_KEY = "evrc.trips";
const MAX_LABEL = 240;
export const MAX_TRIPS = 10;

function load() {
  const parsed = readJson(STORAGE_KEY, []);
  return Array.isArray(parsed) ? parsed : [];
}

function save(list) {
  return writeJson(STORAGE_KEY, list);
}

function makeId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function cleanText(value, fallback = "", max = MAX_LABEL) {
  const text = String(value == null ? "" : value).trim().replace(/\s+/g, " ");
  return (text || fallback).slice(0, max);
}

function nonNegative(value) {
  return Math.max(0, toFiniteNumber(value, 0));
}

export function sanitizeTrip(raw) {
  if (!raw || typeof raw !== "object") return null;

  const label = cleanText(raw.label, "Destino");
  if (!label) return null;

  const hasCoords = isValidLatLng(raw.lat, raw.lng);
  const endedAt = toFiniteNumber(raw.endedAt, 0);

  return {
    id: cleanText(raw.id, makeId(), 80),
    label,
    distanceKm: nonNegative(raw.distanceKm),
    durationSec: nonNegative(raw.durationSec),
    energyKwh: nonNegative(raw.energyKwh),
    costBRL: nonNegative(raw.costBRL),
    lat: hasCoords ? Number(raw.lat) : null,
    lng: hasCoords ? Number(raw.lng) : null,
    endedAt: endedAt > 0 ? endedAt : Date.now(),
  };
}

export function getTrips() {
  const seen = new Set();
  const trips = [];

  for (const raw of load()) {
    const trip = sanitizeTrip(raw);
    if (!trip || seen.has(trip.id)) continue;
    seen.add(trip.id);
    trips.push(trip);
  }

  return trips.sort((a, b) => b.endedAt - a.endedAt).slice(0, MAX_TRIPS);
}

export function addTrip({ label, distanceKm, durationSec, energyKwh, costBRL, lat, lng } = {}) {
  const trip = sanitizeTrip({
    id: makeId(),
    label,
    distanceKm,
    durationSec,
    energyKwh,
    costBRL,
    lat,
    lng,
    endedAt: Date.now(),
  });

  if (!trip) return null;

  const saved = save([trip, ...getTrips()].slice(0, MAX_TRIPS));
  return { ...trip, saved };
}

export function clearTrips() {
  return removeKey(STORAGE_KEY);
}
