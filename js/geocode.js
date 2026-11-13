import { parseCoords } from "./coords.js";
import { isValidLatLng } from "./utils.js";

const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";

export async function geocode(
  query,
  { fetchImpl = globalThis.fetch, timeoutMs = 15000, signal = null } = {}
) {
  const text = String(query == null ? "" : query).trim();
  if (!text) return null;

  const coords = parseCoords(text);
  if (coords) return { ...coords, label: text };

  if (typeof fetchImpl !== "function") {
    throw new Error("Geocoding indisponível.");
  }

  const url = `${NOMINATIM_URL}?format=jsonv2&limit=1&accept-language=pt-BR&q=${encodeURIComponent(text)}`;
  const controller = new AbortController();
  const timeout = Number(timeoutMs);
  const timer =
    Number.isFinite(timeout) && timeout > 0
      ? setTimeout(() => controller.abort(), timeout)
      : null;

  const abort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", abort, { once: true });
  }

  try {
    const res = await fetchImpl(url, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!res || !res.ok) throw new Error(`Geocoding HTTP ${res ? res.status : 0}`);

    const data = await res.json().catch(() => null);
    if (!Array.isArray(data) || !data.length) return null;

    const item = data[0] || {};
    const lat = parseFloat(item.lat);
    const lng = parseFloat(item.lon);
    if (!isValidLatLng(lat, lng)) return null;

    return { lat, lng, label: String(item.display_name || text) };
  } finally {
    if (timer !== null) clearTimeout(timer);
    if (signal) signal.removeEventListener("abort", abort);
  }
}
