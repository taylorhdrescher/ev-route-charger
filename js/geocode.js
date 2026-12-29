import { parseCoords } from "./coords.js";
import { isValidLatLng } from "./utils.js";

const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";
// Photon (komoot) é feito para "buscar enquanto digita"; o Nominatim pede
// que não seja usado assim. Por isso as sugestões vêm do Photon.
const PHOTON_URL = "https://photon.komoot.io/api/";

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

// Monta um nome curto e legível a partir das partes do endereço.
export function placeLabel(props = {}) {
  const p = props || {};
  const street = p.street ? [p.street, p.housenumber].filter(Boolean).join(", ") : "";
  const main = p.name || street || p.city || p.county || p.state || "";
  const place = [p.city || p.county, p.state].filter((part) => part && part !== main);
  return {
    title: String(main),
    subtitle: [...new Set([p.name && street && street !== p.name ? street : "", ...place, p.country])]
      .filter(Boolean)
      .join(" · "),
  };
}

const IGNORED_KEYS = new Set(["waterway", "natural", "landuse"]);

export function parseSuggestions(data, limit = 5) {
  const features = data && Array.isArray(data.features) ? data.features : [];
  const seen = new Set();
  const list = [];
  for (const feature of features) {
    const coords = feature && feature.geometry && feature.geometry.coordinates;
    if (!Array.isArray(coords)) continue;
    // Rios, córregos e afins não são destino de viagem.
    if (IGNORED_KEYS.has(feature.properties && feature.properties.osm_key)) continue;
    const lng = Number(coords[0]);
    const lat = Number(coords[1]);
    if (!isValidLatLng(lat, lng)) continue;
    const { title, subtitle } = placeLabel(feature.properties);
    if (!title) continue;
    const key = `${title}|${subtitle}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    list.push({ lat, lng, title, subtitle, label: [title, ...subtitle.split(" · ")].filter(Boolean).join(", ") });
    if (list.length >= limit) break;
  }
  return list;
}

// Sugestões de lugares enquanto a pessoa digita. Prioriza o que está
// perto de "near" (o centro do mapa) para "Shopping" achar o da cidade.
export async function suggestPlaces(
  query,
  { fetchImpl = globalThis.fetch, near = null, limit = 5, signal = null, timeoutMs = 8000 } = {}
) {
  const text = String(query == null ? "" : query).trim();
  if (text.length < 3) return [];

  const coords = parseCoords(text);
  if (coords) return [{ ...coords, title: text, subtitle: "Coordenadas", label: text }];

  if (typeof fetchImpl !== "function") return [];

  const params = new URLSearchParams({ q: text, limit: String(limit * 2) });
  if (near && isValidLatLng(near.lat, near.lng)) {
    params.set("lat", Number(near.lat).toFixed(4));
    params.set("lon", Number(near.lng).toFixed(4));
    // Viagem de carro elétrico é regional: puxa para a região (zoom 8), não
    // para o bairro. Assim "Ribeirão Preto" acha a cidade, e não a rua.
    params.set("zoom", "8");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const abort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", abort, { once: true });
  }

  try {
    const res = await fetchImpl(`${PHOTON_URL}?${params}`, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!res || !res.ok) throw new Error(`Sugestões HTTP ${res ? res.status : 0}`);
    return parseSuggestions(await res.json().catch(() => null), limit);
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener("abort", abort);
  }
}
