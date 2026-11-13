import { distanceKm, coordLat, coordLng, CHARGE, isValidLatLng, clamp } from "./utils.js";

const SEARCH_WINDOW = 60;
const FALLBACK_KM = 3;

export function buildRouteIndex(coords) {
  const clean = (Array.isArray(coords) ? coords : []).filter(
    (c) => c && isValidLatLng(coordLat(c), coordLng(c))
  );

  if (clean.length === 0) {
    return { coords: [], cumulative: [0], totalKm: 0 };
  }

  const cumulative = [0];
  for (let i = 1; i < clean.length; i++) {
    cumulative.push(
      cumulative[i - 1] +
        distanceKm(
          coordLat(clean[i - 1]),
          coordLng(clean[i - 1]),
          coordLat(clean[i]),
          coordLng(clean[i])
        )
    );
  }
  return { coords: clean, cumulative, totalKm: cumulative[cumulative.length - 1] };
}

function projectOnSegment(lat, lng, aLat, aLng, bLat, bLng) {
  const midLatRad = (((aLat + bLat) / 2) * Math.PI) / 180;
  const cos = Math.cos(midLatRad) || 1e-6;

  const ax = aLng * cos;
  const ay = aLat;
  const bx = bLng * cos;
  const by = bLat;
  const px = lng * cos;
  const py = lat;

  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;

  let t = len2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));

  const cLat = aLat + (bLat - aLat) * t;
  const cLng = aLng + (bLng - aLng) * t;

  return { t, distKm: distanceKm(lat, lng, cLat, cLng) };
}

function scan(coords, cumulative, lat, lng, start, end) {
  let bestKm = Infinity;
  let bestTraveled = cumulative[start] || 0;
  let bestIdx = start;

  for (let i = Math.max(1, start + 1); i <= end; i++) {
    const a = coords[i - 1];
    const b = coords[i];
    const { t, distKm } = projectOnSegment(
      lat,
      lng,
      coordLat(a),
      coordLng(a),
      coordLat(b),
      coordLng(b)
    );

    if (distKm < bestKm) {
      bestKm = distKm;
      bestIdx = i - 1;
      bestTraveled = cumulative[i - 1] + (cumulative[i] - cumulative[i - 1]) * t;
    }
  }

  return { idx: bestIdx, offRouteKm: bestKm, traveledKm: bestTraveled };
}

export function nearestOnRoute(index, lat, lng, hint = null) {
  const { coords, cumulative } = index || {};
  if (!Array.isArray(coords) || coords.length === 0 || !isValidLatLng(lat, lng)) {
    return { idx: 0, offRouteKm: Infinity, traveledKm: 0 };
  }

  const totals =
    Array.isArray(cumulative) && cumulative.length === coords.length
      ? cumulative
      : buildRouteIndex(coords).cumulative;

  if (coords.length === 1) {
    return {
      idx: 0,
      offRouteKm: distanceKm(lat, lng, coordLat(coords[0]), coordLng(coords[0])),
      traveledKm: 0,
    };
  }

  const limited = Number.isInteger(hint) && hint >= 0;
  const start = limited ? Math.max(0, hint - SEARCH_WINDOW) : 0;
  const end = limited ? Math.min(coords.length - 1, hint + SEARCH_WINDOW) : coords.length - 1;

  const result = scan(coords, totals, lat, lng, start, end);

  if (limited && result.offRouteKm > FALLBACK_KM) {
    return scan(coords, totals, lat, lng, 0, coords.length - 1);
  }

  return result;
}

export function pointAtKm(coords, atKm) {
  const target = Number(atKm);
  if (!Number.isFinite(target)) return null;
  return pointAtIndex(buildRouteIndex(coords), target);
}

function pointAtIndex(index, atKm) {
  const { coords: clean, cumulative } = index || {};
  if (!Array.isArray(clean) || !clean.length) return null;
  if (clean.length === 1) {
    const only = clean[0];
    return { lat: coordLat(only), lng: coordLng(only) };
  }

  const distance = Math.max(0, Number(atKm) || 0);
  let acc = 0;

  for (let i = 1; i < clean.length; i++) {
    const a = clean[i - 1];
    const b = clean[i];
    const seg = Math.max(0, Number(cumulative[i]) - Number(cumulative[i - 1]));
    if (acc + seg >= distance) {
      const t = seg === 0 ? 0 : (distance - acc) / seg;
      return {
        lat: coordLat(a) + (coordLat(b) - coordLat(a)) * t,
        lng: coordLng(a) + (coordLng(b) - coordLng(a)) * t,
      };
    }
    acc += seg;
  }

  const last = clean[clean.length - 1];
  return { lat: coordLat(last), lng: coordLng(last) };
}

export function viaPointsFromStops(results) {
  return (results || [])
    .filter((r) => r && r.station && isValidLatLng(r.station.lat, r.station.lon))
    .map((r) => ({ lat: Number(r.station.lat), lng: Number(r.station.lon) }));
}

export function stationsNearRoute(stations, index, maxKm = 2) {
  if (!index) return [];
  const limit = clamp(maxKm, 0, 100);

  return (stations || []).filter((s) => {
    if (!s || !isValidLatLng(s.lat, s.lon)) return false;
    return nearestOnRoute(index, s.lat, s.lon).offRouteKm <= limit;
  });
}

export function reprojectStops(results, coords) {
  const index = buildRouteIndex(coords || []);

  return (results || []).map((r) => {
    if (!r || !r.station || !isValidLatLng(r.station.lat, r.station.lon)) {
      return { ...r, onRoute: false };
    }
    const near = nearestOnRoute(index, r.station.lat, r.station.lon);
    const onRoute = near.offRouteKm <= 0.05;
    return {
      ...r,
      atKm: near.traveledKm,
      detourKm: near.offRouteKm,
      onRoute,
      ...(onRoute ? { lat: r.station.lat, lng: r.station.lon } : {}),
    };
  });
}

export function legDistances(totalKm, stopsKm) {
  const total = Number(totalKm) > 0 ? Number(totalKm) : 0;
  const points = (stopsKm || [])
    .map(Number)
    .filter((k) => Number.isFinite(k) && k > 0 && k < total)
    .sort((a, b) => a - b);

  const bounds = [0, ...points, total];
  const legs = [];
  for (let i = 1; i < bounds.length; i++) {
    legs.push(Math.max(0, bounds[i] - bounds[i - 1]));
  }
  return legs;
}

export function planStops({
  coords,
  totalKm,
  autonomyKm,
  usefulRangeKm,
  arrivePct = CHARGE.arrivePct,
  departPct = CHARGE.departPct,
  maxStops = 12,
}) {
  const stops = [];
  const total = Number(totalKm) > 0 ? Number(totalKm) : 0;
  const autonomy = Number(autonomyKm) > 0 ? Number(autonomyKm) : 0;
  const useful = Number(usefulRangeKm) > 0 ? Number(usefulRangeKm) : 0;
  const limit = Math.max(1, Math.min(50, Math.round(Number(maxStops) || 12)));

  if (!Array.isArray(coords) || coords.length < 2 || !total || !autonomy) return stops;
  if (!(useful > 0) || total <= useful) return stops;

  const betweenStopsKm = autonomy * ((Number(departPct) - Number(arrivePct)) / 100);
  if (!(betweenStopsKm > 0)) return stops;

  const index = buildRouteIndex(coords);
  let atKm = useful;
  let n = 1;

  while (atKm < total - 1 && n <= limit) {
    const point = pointAtIndex(index, atKm);
    if (point) stops.push({ n, atKm, ...point });
    atKm += betweenStopsKm;
    n += 1;
  }

  return stops;
}
