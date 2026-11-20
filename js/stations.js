import { clamp, distanceKm, escapeHtml, isValidLatLng } from "./utils.js";
import { nearestOnRoute } from "./geo.js";

const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
];

const CONNECTOR_KEYS = [
  "type2",
  "type1",
  "chademo",
  "ccs",
  "ccs2",
  "tesla_supercharger",
  "tesla",
  "cee7_4",
  "schuko",
];

function buildQuery(bbox) {
  const [south, west, north, east] = bbox;
  return `[out:json][timeout:25];
(
  node["amenity"="charging_station"](${south},${west},${north},${east});
  way["amenity"="charging_station"](${south},${west},${north},${east});
);
out center 100;`;
}

function normalizeBbox(bbox) {
  if (!Array.isArray(bbox) || bbox.length !== 4) return null;
  const values = bbox.map(Number);
  if (!values.every(Number.isFinite)) return null;
  const [south, west, north, east] = values;
  if (south < -90 || north > 90 || west < -180 || east > 180) return null;
  if (south > north || west > east) return null;
  return values;
}

export function powerFromText(value) {
  const match = String(value).match(/(\d+(?:[.,]\d+)?)\s*k(?:w)?/i);
  if (!match) return 0;
  const power = parseFloat(match[1].replace(",", "."));
  return Number.isFinite(power) ? power : 0;
}

export function parsePower(tags) {
  if (!tags || typeof tags !== "object") return null;
  let max = 0;
  for (const [key, value] of Object.entries(tags)) {
    const isOutput =
      key === "charging:output" || (key.startsWith("socket:") && key.endsWith(":output"));
    if (!isOutput) continue;
    max = Math.max(max, powerFromText(value));
  }
  if (max) return max;

  // Dados brasileiros no OSM costumam usar "capacity" (ex.: "120kw")
  if (tags.capacity) {
    const capacity = String(tags.capacity).toLowerCase();
    if (capacity.includes("k")) max = Math.max(max, powerFromText(capacity));
  }
  if (max) return max;

  return powerFromText(tags.name || tags.description || "") || null;
}

function normalize(el) {
  if (!el || typeof el !== "object") return null;
  const tags = el.tags && typeof el.tags === "object" ? el.tags : {};
  const lat = el.lat ?? el.center?.lat;
  const lon = el.lon ?? el.center?.lon;
  if (!isValidLatLng(lat, lon)) return null;

  const name = tags.name || tags.operator || tags.brand || "Posto sem nome";
  const connectors = CONNECTOR_KEYS.filter((k) => {
    const value = tags[`socket:${k}`];
    return value != null && !/^(no|none|false|0)$/i.test(String(value).trim());
  });
  if (!connectors.length) {
    if (/\bDC\b/i.test(name)) connectors.push("DC");
    else if (/\bAC\b/i.test(name)) connectors.push("AC");
  }

  return {
    id: `${el.type || "node"}/${el.id ?? "desconhecido"}`,
    lat: Number(lat),
    lon: Number(lon),
    name,
    operator: tags.operator || tags.brand || "",
    power: parsePower(tags),
    connectors,
    hours: tags.opening_hours || "",
    fee: tags.fee === "yes" ? "Cobrança" : tags.fee === "no" ? "Grátis" : "",
    status: tags.opening_hours === "24/7" ? "24h" : "",
  };
}

export function normalizeStation(el) {
  return normalize(el);
}

const OVERPASS_ATTEMPT_MS = 8000;
const OVERPASS_TOTAL_MS = 20000;

async function overpassRequest(endpoint, query, timeoutMs = OVERPASS_ATTEMPT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `data=${encodeURIComponent(query)}`,
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function overpassGet(endpoint, query, timeoutMs = OVERPASS_ATTEMPT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const sep = endpoint.includes("?") ? "&" : "?";
    const res = await fetch(`${endpoint}${sep}data=${encodeURIComponent(query)}`, {
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

const CACHE_TTL_MS = 5 * 60 * 1000;
const CACHE_MAX_ENTRIES = 24;
const stationsCache = new Map();

function bboxKey(bbox) {
  return bbox.map((v) => Number(v).toFixed(3)).join(",");
}

function cacheSet(key, entry) {
  stationsCache.delete(key);
  stationsCache.set(key, entry);
  while (stationsCache.size > CACHE_MAX_ENTRIES) {
    const oldest = stationsCache.keys().next().value;
    stationsCache.delete(oldest);
  }
}

export function clearStationsCache() {
  stationsCache.clear();
}

export function stationsCacheSize() {
  return stationsCache.size;
}

export async function fetchChargingStations(bbox, { force = false } = {}) {
  const area = normalizeBbox(bbox);
  if (!area) throw new Error("Área de busca inválida.");
  const key = bboxKey(area);
  const cached = stationsCache.get(key);
  if (!force && cached && Date.now() - cached.at < CACHE_TTL_MS) {
    cacheSet(key, cached);
    return cached.data;
  }

  const query = buildQuery(area);
  const deadline = Date.now() + OVERPASS_TOTAL_MS;
  let lastError = null;

  for (const endpoint of OVERPASS_ENDPOINTS) {
    for (const request of [overpassRequest, overpassGet]) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) break;
      const timeoutMs = Math.max(1, Math.min(OVERPASS_ATTEMPT_MS, remaining));

      try {
        const data = await request(endpoint, query, timeoutMs);
        const elements = Array.isArray(data && data.elements) ? data.elements : [];
        const stations = dedupeStations(elements.map(normalize).filter(Boolean));
        cacheSet(key, { at: Date.now(), data: stations });
        return stations;
      } catch (err) {
        lastError = err;
        console.warn(`Overpass falhou em ${endpoint}:`, err);
      }
    }
  }

  throw lastError || new Error("Overpass indisponível. Tente novamente em instantes.");
}

async function searchNear(lat, lng, radiusKm, filters) {
  if (!isValidLatLng(lat, lng)) return null;
  const radius = clamp(radiusKm, 0.5, 50);
  const latSpan = radius / 111.32;
  const cos = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const lngSpan = radius / (111.32 * cos);

  const stations = filterStations(
    await fetchChargingStations([
      lat - latSpan,
      lng - lngSpan,
      lat + latSpan,
      lng + lngSpan,
    ]),
    filters || {}
  );
  if (!stations.length) return null;

  const scored = stations.map((s) => ({
    station: s,
    detourKm: distanceKm(lat, lng, s.lat, s.lon),
    fast: (s.power || 0) >= 50,
    score: stationScore(s, { userPos: { lat, lng } }),
  }));

  scored.sort((a, b) => a.score - b.score || a.detourKm - b.detourKm);

  return { ...scored[0].station, detourKm: scored[0].detourKm, radiusKm: radius };
}

export function stationScore(station, { userPos = null, preferFast = true } = {}) {
  if (!station || !isValidLatLng(station.lat, station.lon)) return Infinity;

  const hasUserPos = userPos && isValidLatLng(userPos.lat, userPos.lng);
  const detourKm = hasUserPos
    ? distanceKm(userPos.lat, userPos.lng, station.lat, station.lon)
    : Math.max(0, Number(station.detourKm) || 0);
  const power = Number(station.power) || 0;
  const fastBonus = preferFast && power >= 50 ? 2 : 0;
  const powerBonus = Math.min(3, power / 100);

  return detourKm - fastBonus - powerBonus;
}

export async function findStationNear(lat, lng, radiusKm = 8, filters = null) {
  if (!isValidLatLng(lat, lng)) return null;
  const radius = clamp(radiusKm, 0.5, 50);
  const first = await searchNear(lat, lng, radius, filters);
  if (first) return first;
  if (radius >= 20) return null;
  return searchNear(lat, lng, 20, filters);
}

export const CONNECTOR_FILTERS = {
  ccs: ["ccs", "ccs2", "combo"],
  chademo: ["chademo"],
  type2: ["type2", "type1"],
  tesla: ["tesla", "tesla_supercharger"],
  ac: ["ac", "schuko", "cee7_4"],
};

export function stationMatchesConnector(station, filterId) {
  if (!filterId) return true;
  if (!station) return false;
  const keys = CONNECTOR_FILTERS[filterId];
  if (!keys) return true;
  const connectors = (Array.isArray(station.connectors) ? station.connectors : []).map((c) =>
    String(c).toLowerCase()
  );
  if (!connectors.length) return false;
  return connectors.some((c) => keys.includes(c));
}

export function filterStations(
  list,
  { minPower = 0, maxPower = 0, connector = "", freeOnly = false, open24h = false } = {}
) {
  const min = Math.max(0, Number(minPower) || 0);
  const max = Math.max(0, Number(maxPower) || 0);

  return (list || []).filter((st) => {
    if (!st || typeof st !== "object") return false;
    if (min > 0 && !(Number(st.power) >= min)) return false;
    if (max > 0 && !(Number(st.power) <= max)) return false;
    if (!stationMatchesConnector(st, connector)) return false;
    if (freeOnly && st.fee !== "Grátis") return false;
    if (open24h && st.status !== "24h") return false;
    return true;
  });
}

function normalizeText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/24\s*\/\s*7/g, "24h");
}

export function dedupeStations(list, maxKm = 0.05) {
  const out = [];
  const limit = clamp(maxKm, 0, 10);

  for (const station of list || []) {
    if (!station || !isValidLatLng(station.lat, station.lon)) continue;
    const duplicate = out.some(
      (kept) =>
        (kept.id && station.id && kept.id === station.id) ||
        (normalizeText(kept.name) === normalizeText(station.name) &&
          distanceKm(kept.lat, kept.lon, station.lat, station.lon) <= limit)
    );
    if (!duplicate) out.push(station);
  }

  return out;
}

export function stationSummary(list) {
  const stations = (list || []).filter((s) => s && typeof s === "object");
  return {
    total: stations.length,
    fast: stations.filter((s) => Number(s.power) >= 50).length,
    free: stations.filter((s) => s.fee === "Grátis").length,
    open24h: stations.filter((s) => s.status === "24h").length,
    unknownPower: stations.filter((s) => !Number(s.power)).length,
  };
}

export function sortStations(
  list,
  mode = "distance",
  { userPos = null, routeIndex = null, routeMode = false } = {}
) {
  const sorted = (list || []).filter((s) => s && isValidLatLng(s.lat, s.lon));
  const hasUserPos = userPos && isValidLatLng(userPos.lat, userPos.lng);

  const byDistance = (a, b) => {
    if (!hasUserPos) return 0;
    return (
      distanceKm(userPos.lat, userPos.lng, a.lat, a.lon) -
      distanceKm(userPos.lat, userPos.lng, b.lat, b.lon)
    );
  };

  if (mode === "power") {
    sorted.sort((a, b) => (Number(b.power) || 0) - (Number(a.power) || 0) || byDistance(a, b));
  } else if (mode === "name") {
    sorted.sort(
      (a, b) => String(a.name).localeCompare(String(b.name), "pt-BR") || byDistance(a, b)
    );
  } else if (mode === "free") {
    sorted.sort(
      (a, b) =>
        Number(b.fee === "Grátis") - Number(a.fee === "Grátis") || byDistance(a, b)
    );
  } else if (routeIndex && routeMode) {
    const ranked = sorted.map((station) => ({
      station,
      traveledKm: nearestOnRoute(routeIndex, station.lat, station.lon).traveledKm,
    }));
    ranked.sort(
      (a, b) =>
        a.traveledKm - b.traveledKm ||
        (Number(b.station.power) || 0) - (Number(a.station.power) || 0)
    );
    return ranked.map((item) => item.station);
  } else {
    sorted.sort(byDistance);
  }

  return sorted;
}

export function searchStations(list, query) {
  const terms = normalizeText(query).trim().split(/\s+/).filter(Boolean);
  if (!terms.length) return (list || []).filter((st) => st && typeof st === "object");
  return (list || []).filter((st) => {
    if (!st || typeof st !== "object") return false;
    const connectors = Array.isArray(st.connectors) ? st.connectors : [];
    const haystack = normalizeText(
      [st.name, st.operator, st.fee, st.hours, ...connectors].join(" ")
    );
    return terms.every((term) => haystack.includes(term));
  });
}

export function stationPopupHtml(st) {
  if (!st || !isValidLatLng(st.lat, st.lon)) return "";
  const rows = [];
  const connectors = Array.isArray(st.connectors) ? st.connectors : [];
  const power = Number(st.power) || 0;
  if (st.operator) rows.push(`<div><strong>Operador:</strong> ${escapeHtml(st.operator)}</div>`);
  if (power) rows.push(`<div><strong>Potência:</strong> ${power} kW</div>`);
  if (connectors.length) {
    rows.push(
      `<div><strong>Conectores:</strong> ${connectors.map(escapeHtml).join(", ")}</div>`
    );
  }
  if (st.hours) rows.push(`<div><strong>Horário:</strong> ${escapeHtml(st.hours)}</div>`);
  if (st.fee) rows.push(`<div><strong>Tarifa:</strong> ${escapeHtml(st.fee)}</div>`);

  const lat = Number(st.lat);
  const lng = Number(st.lon);
  const osmUrl = `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`;
  const mapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  const coords = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;

  return `
    <div class="station-popup">
      <div class="station-popup-title">${escapeHtml(st.name || "Posto sem nome")}</div>
      ${rows.join("") || "<div>Sem detalhes cadastrados.</div>"}
      <button class="btn btn-secondary station-route-btn" type="button" data-station-id="${escapeHtml(st.id || "")}">Traçar até aqui</button>
      <button class="btn btn-secondary station-copy-btn" type="button" data-copy-lat="${lat}" data-copy-lng="${lng}" data-copy-text="${escapeHtml(coords)}">Copiar coordenadas</button>
      <a class="btn btn-secondary station-osm-link" href="${escapeHtml(osmUrl)}" target="_blank" rel="noopener noreferrer">Ver no OpenStreetMap</a>
      <a class="btn btn-secondary station-osm-link" href="${escapeHtml(mapsUrl)}" target="_blank" rel="noopener noreferrer">Abrir no Google Maps</a>
    </div>`;
}
