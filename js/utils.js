export function distanceKm(aLat, aLon, bLat, bLon) {
  if (!isValidLatLng(aLat, aLon) || !isValidLatLng(bLat, bLon)) return 0;
  const R = 6371;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLon = ((bLon - aLon) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((aLat * Math.PI) / 180) *
      Math.cos((bLat * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

export function clamp(value, min, max) {
  const n = Number(value);
  const lo = Number(min);
  const hi = Number(max);
  if (!Number.isFinite(n)) return Number.isFinite(lo) ? lo : 0;
  if (Number.isFinite(lo) && n < lo) return lo;
  if (Number.isFinite(hi) && n > hi) return hi;
  return n;
}

export function toFiniteNumber(value, fallback = 0) {
  if (value === null || value === undefined || value === "") return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function isCoordValue(value) {
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value === "string") {
    return value.trim() !== "" && Number.isFinite(Number(value));
  }
  return false;
}

export function isValidLatLng(lat, lng) {
  if (!isCoordValue(lat) || !isCoordValue(lng)) return false;
  const a = Number(lat);
  const b = Number(lng);
  return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180;
}

export function sanitizeMapView(view) {
  if (!view || typeof view !== "object") return null;
  const lat = Number(view.lat);
  const lng = Number(view.lng);
  const zoom = Number(view.zoom);
  if (!isValidLatLng(lat, lng) || !Number.isFinite(zoom) || zoom < 1 || zoom > 19) return null;
  return { lat, lng, zoom };
}

export function debounce(fn, wait = 150) {
  let timer = null;
  let lastArgs = [];

  const debounced = (...args) => {
    lastArgs = args;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      fn(...lastArgs);
    }, Math.max(0, Number(wait) || 0));
  };

  debounced.cancel = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };

  debounced.flush = () => {
    if (timer === null) return;
    clearTimeout(timer);
    timer = null;
    fn(...lastArgs);
  };

  debounced.pending = () => timer !== null;

  return debounced;
}

export function escapeHtml(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );
}

export function coordLat(c) {
  return Array.isArray(c) ? c[0] : c.lat;
}

export function coordLng(c) {
  return Array.isArray(c) ? c[1] : c.lng;
}

export const CHARGE = { arrivePct: 10, departPct: 80, searchRadiusKm: 8 };

export function formatDistance(meters) {
  const n = Number(meters);
  if (!Number.isFinite(n) || n < 0) return "—";
  if (n >= 1000) return `${(n / 1000).toFixed(1)} km`;
  return `${Math.round(n)} m`;
}

export function formatDuration(seconds) {
  const n = Number(seconds);
  if (!Number.isFinite(n) || n < 0) return "—";
  const total = Math.round(n);
  let h = Math.floor(total / 3600);
  let min = Math.round((total % 3600) / 60);
  if (min === 60) {
    h += 1;
    min = 0;
  }
  if (h > 0) return `${h}h ${String(min).padStart(2, "0")}min`;
  return `${min} min`;
}

export function formatEta(seconds, now = Date.now()) {
  const s = Number(seconds);
  if (!Number.isFinite(s) || s < 0) return "—";
  const date = new Date(now + s * 1000);
  const time = date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const sameDay = date.toDateString() === new Date(now).toDateString();
  if (sameDay) return time;

  const day = date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  return `${day} ${time}`;
}

export function formatBRL(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function formatBytes(bytes) {
  const n = Math.max(0, Number(bytes) || 0);
  if (n < 1024) return `${Math.round(n)} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function chargingEnergyKwh(kwh, arrivePct = CHARGE.arrivePct, departPct = CHARGE.departPct) {
  const capacity = Number(kwh) > 0 ? Number(kwh) : 50;
  const arrive = clamp(arrivePct, 0, 100);
  const depart = clamp(departPct, 0, 100);
  return (capacity * Math.max(0, depart - arrive)) / 100;
}

export function chargingMinutes(kwh, powerKw, arrivePct = CHARGE.arrivePct, departPct = CHARGE.departPct) {
  const power = Number(powerKw) > 0 ? Number(powerKw) : 22;
  const energy = chargingEnergyKwh(kwh, arrivePct, departPct);
  return Math.round((energy / power) * 60);
}

export function stopCostBRL(stop, pricePerKwh) {
  if (!stop || !stop.energyKwh) return 0;
  if (stop.free) return 0;
  return Math.max(0, stop.energyKwh * (Number(pricePerKwh) || 0));
}

export function energyForDistance(kwh, autonomy, km) {
  const capacity = Number(kwh) > 0 ? Number(kwh) : 0;
  const range = Number(autonomy) > 0 ? Number(autonomy) : 0;
  const distance = Number(km) > 0 ? Number(km) : 0;
  if (!capacity || !range || !distance) return 0;
  return (distance / range) * capacity;
}

export function effectiveChargePower(stationPower, maxKw) {
  const power = Number(stationPower) > 0 ? Number(stationPower) : 0;
  const max = Number(maxKw) > 0 ? Number(maxKw) : 0;
  if (max && power) return Math.min(power, max);
  return max || power;
}

export function tripTotals({ totalKm = 0, kwh, autonomy, pricePerKwh = 0, stopsResults = [] } = {}) {
  const stops = Array.isArray(stopsResults) ? stopsResults : [];
  const energyKwh = energyForDistance(kwh, autonomy, totalKm);
  const energyCost = energyKwh * (Number(pricePerKwh) || 0);
  const chargeCost = stops.reduce((acc, s) => acc + stopCostBRL(s, pricePerKwh), 0);
  const chargeMin = stops.reduce((acc, s) => acc + (Number(s && s.chargeMin) || 0), 0);
  const chargeKwh = stops.reduce((acc, s) => acc + (Number(s && s.energyKwh) || 0), 0);

  return {
    energyKwh,
    energyCost,
    chargeCost,
    chargeMin,
    chargeKwh,
    totalCost: energyCost + chargeCost,
    totalEnergyKwh: energyKwh + chargeKwh,
  };
}

export function estimateBatteryPct({
  traveledKm,
  totalKm,
  stopsKm = [],
  startPct = 80,
  departPct = 80,
  kwh,
  autonomy,
}) {
  const range = Number(autonomy) > 0 ? Number(autonomy) : 1;
  const total = Number(totalKm) > 0 ? Number(totalKm) : 0;
  const traveled = Number.isFinite(Number(traveledKm)) ? Math.max(0, Number(traveledKm)) : 0;

  const stops = (stopsKm || [])
    .map(Number)
    .filter((k) => Number.isFinite(k) && k > 0 && k < total)
    .sort((a, b) => a - b);

  const bounds = [0, ...stops, total];
  let leg = 0;
  for (let i = 1; i < bounds.length - 1; i++) {
    if (traveled >= bounds[i]) leg = i;
  }

  const legStart = bounds[leg];
  const basePct = clamp(leg === 0 ? startPct : departPct, 0, 100);
  const consumedKm = Math.max(0, traveled - legStart);
  const usedPct = (consumedKm / range) * 100;

  return Math.max(0, Math.min(100, basePct - usedPct));
}
