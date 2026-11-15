import { setUserPosition } from "./map.js";
import { buildRouteIndex, nearestOnRoute, pointAtKm } from "./geo.js";
import { isValidLatLng } from "./utils.js";
import {
  GPS_STALE_MS,
  simulationStepKm,
  advanceKm,
  progressPercent,
  remainingKm,
  gpsIsStale,
} from "./tripMath.js";

export { buildRouteIndex, nearestOnRoute };

const DEVIATE_THRESHOLD_KM = 0.15;
const DEVIATE_TICKS = 3;

let watchId = null;
let simTimer = null;
let simState = null;
let routeIndex = null;
let handlers = {};
let offRouteStreak = 0;
let deviateFired = false;
let lastIdx = 0;
let gpsTimer = null;
let lastFixAt = 0;
let gpsStaleFired = false;

function emit(name, ...args) {
  const fn = handlers[name];
  if (typeof fn === "function") return fn(...args);
  return undefined;
}

function clearGpsTimer() {
  if (gpsTimer !== null) {
    clearInterval(gpsTimer);
    gpsTimer = null;
  }
}

function clearSimTimer() {
  if (simTimer !== null) {
    clearInterval(simTimer);
    simTimer = null;
  }
}

function hasGeolocation() {
  return typeof navigator !== "undefined" && Boolean(navigator.geolocation);
}

export function updateRouteIndex(index) {
  routeIndex = index;
  offRouteStreak = 0;
  deviateFired = false;
  lastIdx = 0;
}

export function resetDeviation() {
  offRouteStreak = 0;
  deviateFired = false;
}

export function isTripActive() {
  return watchId !== null || simState !== null;
}

export function isSimulating() {
  return simState !== null;
}

export function isSimulationPaused() {
  return simState !== null && simTimer === null;
}

export function stopTrip() {
  if (watchId !== null && hasGeolocation()) {
    try {
      navigator.geolocation.clearWatch(watchId);
    } catch (err) {
      console.warn("Não foi possível encerrar o GPS:", err);
    }
  }
  clearSimTimer();
  clearGpsTimer();
  simState = null;
  watchId = null;
  routeIndex = null;
  handlers = {};
  offRouteStreak = 0;
  deviateFired = false;
  lastIdx = 0;
  lastFixAt = 0;
  gpsStaleFired = false;
}

export function processPosition({ lat, lng } = {}) {
  if (!routeIndex || !isValidLatLng(lat, lng)) return null;

  setUserPosition(lat, lng, false);

  const near = nearestOnRoute(routeIndex, lat, lng, lastIdx);
  lastIdx = near.idx;
  const off = near.offRouteKm > DEVIATE_THRESHOLD_KM;
  offRouteStreak = off ? offRouteStreak + 1 : 0;

  const progress = {
    traveledKm: near.traveledKm,
    totalKm: routeIndex.totalKm,
    remainingKm: remainingKm(routeIndex.totalKm, near.traveledKm),
    offRouteKm: near.offRouteKm,
    offRoute: off,
    percent: progressPercent(near.traveledKm, routeIndex.totalKm),
    lat,
    lng,
  };

  emit("onProgress", progress);

  if (offRouteStreak >= DEVIATE_TICKS && !deviateFired) {
    deviateFired = true;
    emit("onDeviate", progress);
  }

  return progress;
}

export function startTrip({ index, onProgress, onDeviate, onStatus } = {}) {
  stopTrip();
  handlers = { onProgress, onDeviate, onStatus };

  if (!index || !Array.isArray(index.coords) || index.coords.length < 2 || !(Number(index.totalKm) > 0)) {
    emit("onStatus", "Trace uma rota antes de iniciar a viagem.");
    return false;
  }

  if (!hasGeolocation()) {
    emit("onStatus", "Geolocalização não suportada neste navegador.");
    return false;
  }

  routeIndex = index;
  lastIdx = 0;
  lastFixAt = Date.now();
  gpsStaleFired = false;

  try {
    watchId = navigator.geolocation.watchPosition(
      (pos) => {
        lastFixAt = Date.now();
        gpsStaleFired = false;
        processPosition({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      },
      (err) => {
        if (err && err.code === 1) {
          emit("onStatus", "Permissão de localização negada. Libere o GPS para acompanhar a viagem.");
        } else if (err && err.code === 3) {
          emit("onStatus", "Sinal GPS fraco ou tempo esgotado.");
        } else {
          emit("onStatus", `GPS indisponível (erro ${err && err.code}).`);
        }
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }
    );
  } catch (err) {
    emit("onStatus", "Não foi possível iniciar o GPS.");
    stopTrip();
    return false;
  }

  clearGpsTimer();
  gpsTimer = setInterval(() => {
    if (watchId === null || gpsStaleFired) return;
    if (gpsIsStale(lastFixAt, Date.now(), GPS_STALE_MS)) {
      gpsStaleFired = true;
      emit("onStatus", "Sem atualizações do GPS há mais de 20 s. Verifique o sinal.");
    }
  }, 5000);

  return true;
}

export function startSimulation({
  index,
  coords,
  onProgress,
  onDeviate,
  onStatus,
  onComplete,
  steps = 60,
  intervalMs = 400,
} = {}) {
  stopTrip();
  handlers = { onProgress, onDeviate, onStatus, onComplete };

  const routeCoords = coords || (index && index.coords);
  const built = buildRouteIndex(routeCoords);
  if (built.coords.length < 2 || !(built.totalKm > 0)) {
    emit("onStatus", "Trace uma rota antes de simular a viagem.");
    return false;
  }

  routeIndex = built;
  lastIdx = 0;

  simState = {
    coords: built.coords,
    totalKm: built.totalKm,
    km: 0,
    stepKm: simulationStepKm(built.totalKm, steps),
    intervalMs: Math.max(50, Number(intervalMs) || 400),
  };
  simTimer = setInterval(tickSimulation, simState.intervalMs);

  return true;
}

function tickSimulation() {
  if (!simState) return;

  simState.km = advanceKm(simState.km, simState.stepKm, simState.totalKm);
  const point = pointAtKm(simState.coords, simState.km);
  if (point) processPosition({ lat: point.lat, lng: point.lng });
  if (!simState) return;

  if (simState.km >= simState.totalKm) {
    const done = { totalKm: simState.totalKm, km: simState.km };
    const complete = handlers.onComplete;
    emit("onStatus", "Simulação concluída.");
    stopTrip();
    if (typeof complete === "function") complete(done);
  }
}

export function pauseSimulation() {
  if (!simState || simTimer === null) return false;
  clearSimTimer();
  return true;
}

export function resumeSimulation() {
  if (!simState || simTimer !== null) return false;
  simTimer = setInterval(tickSimulation, simState.intervalMs);
  return true;
}
