import { isValidLatLng } from "./utils.js";

const MAX_LABEL = 160;
const MAX_PART = 60;

export function cleanLabel(value, fallback = "") {
  const text = String(value == null ? "" : value).trim().replace(/\s+/g, " ");
  return (text || fallback).slice(0, MAX_LABEL);
}

export function buildShareUrl(destination, base = "https://example.com/app/") {
  if (!destination || !isValidLatLng(destination.lat, destination.lng)) return "";

  const label = cleanLabel(destination.label);
  if (!label) return "";

  try {
    const url = new URL(base);
    url.searchParams.set("lat", String(Number(destination.lat)));
    url.searchParams.set("lng", String(Number(destination.lng)));
    url.searchParams.set("label", label);
    return url.toString();
  } catch (err) {
    return "";
  }
}

export function buildShareText({ label, distanceText, etaText } = {}) {
  const safeLabel = cleanLabel(label, "destino") || "destino";
  const parts = [`Rota até ${safeLabel}`];
  const distance = String(distanceText == null ? "" : distanceText).trim().slice(0, MAX_PART);
  const eta = String(etaText == null ? "" : etaText).trim().slice(0, MAX_PART);
  if (distance) parts.push(distance);
  if (eta) parts.push(`chegada ${eta}`);
  return parts.join(" · ");
}

export function parseShareParams(search) {
  const params = new URLSearchParams(search);
  if (!params.has("lat") || !params.has("lng")) return null;

  const latRaw = String(params.get("lat") || "").trim();
  const lngRaw = String(params.get("lng") || "").trim();
  if (!latRaw || !lngRaw) return null;

  const lat = Number(latRaw);
  const lng = Number(lngRaw);
  const label = cleanLabel(params.get("label"));

  if (!isValidLatLng(lat, lng) || !label) return null;

  return { lat, lng, label };
}
