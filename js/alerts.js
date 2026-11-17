import { clamp, distanceKm, escapeHtml, isValidLatLng, toFiniteNumber } from "./utils.js";
import { readJson, removeKey, writeJson } from "./storage.js";

const STORAGE_KEY = "evrc.alerts";
const MUTE_KEY = "evrc.alertMute";
const DUPLICATE_KM = 0.05;
const MAX_TEXT = 140;
const MAX_MUTE_MIN = 120;

export const ALERT_TYPES = {
  policia: { label: "Polícia", color: "#ef4444", code: "PO", ttlMin: 60, priority: 1 },
  acidente: { label: "Acidente", color: "#dc2626", code: "AC", ttlMin: 90, priority: 1 },
  radar: { label: "Radar", color: "#f97316", code: "RA", ttlMin: 120, priority: 2 },
  fiscalizacao: { label: "Fiscalização", color: "#8b5cf6", code: "FI", ttlMin: 60, priority: 2 },
  pardal: { label: "Pardal", color: "#f59e0b", code: "PA", ttlMin: 120, priority: 3 },
  alagamento: { label: "Alagamento", color: "#06b6d4", code: "AL", ttlMin: 180, priority: 4 },
  obras: { label: "Obras", color: "#eab308", code: "OB", ttlMin: 480, priority: 5 },
  buraco: { label: "Buraco", color: "#a3a3a3", code: "BU", ttlMin: 360, priority: 6 },
};

export const ALERT_COLORS = Object.fromEntries(
  Object.entries(ALERT_TYPES).map(([type, meta]) => [type, meta.color])
);

export const ALERT_PRIORITY = Object.fromEntries(
  Object.entries(ALERT_TYPES).map(([type, meta]) => [type, meta.priority])
);

function makeId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function load() {
  const parsed = readJson(STORAGE_KEY, []);
  return Array.isArray(parsed) ? parsed : [];
}

function save(list) {
  return writeJson(STORAGE_KEY, list);
}

function isExpired(alert) {
  return Number(alert.expiresAt) <= Date.now();
}

export function isValidAlert(alert) {
  return Boolean(
    alert &&
      ALERT_TYPES[alert.type] &&
      isValidLatLng(alert.lat, alert.lng) &&
      Number.isFinite(Number(alert.createdAt)) &&
      Number.isFinite(Number(alert.expiresAt))
  );
}

export function sanitizeAlert(raw) {
  if (!isValidAlert(raw)) return null;

  const note = String(raw.note == null ? "" : raw.note).trim().slice(0, MAX_TEXT);

  return {
    id: String(raw.id || makeId()).slice(0, 80),
    type: raw.type,
    lat: Number(raw.lat),
    lng: Number(raw.lng),
    createdAt: Number(raw.createdAt),
    expiresAt: Number(raw.expiresAt),
    note,
  };
}

export function dedupeAlerts(list, maxKm = DUPLICATE_KM) {
  const out = [];
  const limit = Math.max(0, toFiniteNumber(maxKm, DUPLICATE_KM));

  for (const alert of list || []) {
    if (!isValidAlert(alert)) continue;
    const duplicate = out.some(
      (kept) =>
        (kept.id && alert.id && kept.id === alert.id) ||
        (kept.type === alert.type &&
          distanceKm(kept.lat, kept.lng, alert.lat, alert.lng) <= limit)
    );
    if (!duplicate) out.push(alert);
  }

  return out;
}

export function getActiveAlerts() {
  const list = dedupeAlerts(
    load()
      .map(sanitizeAlert)
      .filter((a) => a && !isExpired(a))
  );
  save(list);
  return list;
}

export function filterAlerts(list, type = "", { origin = null, maxKm = 0 } = {}) {
  const alerts = list || [];
  const filtered = type ? alerts.filter((a) => a.type === type) : alerts;
  const limit = Math.max(0, toFiniteNumber(maxKm, 0));
  if (!origin || !isValidLatLng(origin.lat, origin.lng) || !limit) return filtered;

  return filtered.filter(
    (alert) => alertDistanceKm(origin.lat, origin.lng, alert) <= limit
  );
}

export function alertDistanceKm(lat, lng, alert) {
  if (!isValidLatLng(lat, lng) || !alert || !isValidLatLng(alert.lat, alert.lng)) {
    return Infinity;
  }
  return distanceKm(Number(lat), Number(lng), Number(alert.lat), Number(alert.lng));
}

export function sortAlertsByDistance(list, origin) {
  const sorted = [...(list || [])];
  if (!origin || !isValidLatLng(origin.lat, origin.lng)) return sorted;

  return sorted.sort(
    (a, b) =>
      alertDistanceKm(origin.lat, origin.lng, a) -
        alertDistanceKm(origin.lat, origin.lng, b) ||
      Number(b.createdAt) - Number(a.createdAt)
  );
}

export function sortAlerts(list, mode = "priority") {
  const sorted = [...(list || [])].filter((a) => a && ALERT_TYPES[a.type]);

  if (mode === "recent") {
    return sorted.sort((a, b) => Number(b.createdAt) - Number(a.createdAt));
  }

  return sorted.sort((a, b) => {
    const pa = ALERT_TYPES[a.type]?.priority ?? 99;
    const pb = ALERT_TYPES[b.type]?.priority ?? 99;
    return pa - pb || Number(b.createdAt) - Number(a.createdAt);
  });
}

export function alertStats(list) {
  const alerts = list || [];
  const byType = {};
  for (const alert of alerts) {
    if (!alert || !ALERT_TYPES[alert.type]) continue;
    byType[alert.type] = (byType[alert.type] || 0) + 1;
  }

  const now = Date.now();
  return {
    total: alerts.length,
    byType,
    expiringSoon: alerts.filter((a) => {
      if (!a) return false;
      const left = Number(a.expiresAt) - now;
      return left > 0 && left <= 30 * 60000;
    }).length,
    newest: alerts.reduce(
      (latest, alert) => Math.max(latest, Number(alert && alert.createdAt) || 0),
      0
    ),
  };
}

export function addAlert({ type, lat, lng }) {
  const t = ALERT_TYPES[type];
  if (!t || !isValidLatLng(lat, lng)) return null;

  const list = getActiveAlerts();
  const existing = list.find(
    (a) => a.type === type && distanceKm(a.lat, a.lng, lat, lng) <= DUPLICATE_KM
  );
  if (existing) return existing;

  const now = Date.now();
  const alert = {
    id: makeId(),
    type,
    lat: Number(lat),
    lng: Number(lng),
    createdAt: now,
    expiresAt: now + t.ttlMin * 60000,
  };

  list.push(alert);
  if (!save(dedupeAlerts(list))) return null;
  return alert;
}

export function removeAlert(id) {
  return save(getActiveAlerts().filter((a) => a.id !== id));
}

export function ageMinutes(alert) {
  if (!alert) return 0;
  return Math.max(0, Math.round((Date.now() - toFiniteNumber(alert.createdAt, Date.now())) / 60000));
}

export function minutesLeft(alert) {
  if (!alert) return 0;
  return Math.max(0, Math.round((toFiniteNumber(alert.expiresAt, Date.now()) - Date.now()) / 60000));
}

export function nearestAlert(lat, lng, maxKm = 2) {
  if (!isValidLatLng(lat, lng) || alertsMuted()) return null;
  const limit = Math.max(0, toFiniteNumber(maxKm, 2));
  let best = null;
  let bestKm = Infinity;

  for (const alert of getActiveAlerts()) {
    const km = distanceKm(lat, lng, alert.lat, alert.lng);
    if (km < bestKm) {
      bestKm = km;
      best = alert;
    }
  }

  if (!best || bestKm > limit) return null;
  return { alert: best, km: bestKm };
}

export function muteAlerts(minutes = 15) {
  const mins = clamp(minutes, 1, MAX_MUTE_MIN);
  const until = Date.now() + mins * 60000;
  if (!writeJson(MUTE_KEY, { until })) return 0;
  return until;
}

export function unmuteAlerts() {
  return removeKey(MUTE_KEY);
}

export function alertsMuted(now = Date.now()) {
  const mute = readJson(MUTE_KEY, null);
  return Boolean(mute && Number(mute.until) > Number(now));
}

export function muteRemainingMinutes(now = Date.now()) {
  const mute = readJson(MUTE_KEY, null);
  if (!mute || !(Number(mute.until) > Number(now))) return 0;
  return Math.max(1, Math.ceil((Number(mute.until) - Number(now)) / 60000));
}

export function isSpeechSupported() {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

let audioCtx = null;

export function playBeep() {
  if (typeof window === "undefined") return false;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return false;

  try {
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.2, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.4);
    return true;
  } catch (err) {
    console.warn("Beep indisponível:", err);
    return false;
  }
}

export function speakText(text) {
  if (!isSpeechSupported()) return false;

  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = "pt-BR";
  utter.rate = 1;
  utter.pitch = 1;
  window.speechSynthesis.speak(utter);
  return true;
}

export function speakAlert(alert, km) {
  if (!alert) return false;
  const t = ALERT_TYPES[alert.type];
  if (!t) return false;

  const distanceKmValue = Math.max(0, Number(km) || 0);
  const meters = distanceKmValue * 1000;
  const distance =
    distanceKmValue < 1
      ? `${Math.max(50, Math.round(meters / 50) * 50)} metros`
      : `${distanceKmValue.toFixed(1)} quilômetros`;

  return speakText(`Atenção: ${t.label} a ${distance}.`);
}

export function alertPopupHtml(alert) {
  if (!alert) return "";
  const t = ALERT_TYPES[alert.type];
  if (!t) return "";
  const note = alert.note ? `<div>${escapeHtml(alert.note)}</div>` : "";
  return `
    <div class="station-popup">
      <div class="station-popup-title">${t.code} · ${t.label}</div>
      ${note}
      <div>Há ${ageMinutes(alert)} min · some em ${minutesLeft(alert)} min</div>
      <button class="btn btn-secondary alert-remove-btn" data-id="${escapeHtml(alert.id)}" type="button">Remover</button>
    </div>`;
}
