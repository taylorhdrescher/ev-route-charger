import { clamp, toFiniteNumber } from "./utils.js";

export const GPS_STALE_MS = 20000;

export function simulationStepKm(totalKm, steps = 60) {
  const total = toFiniteNumber(totalKm, 0);
  if (total <= 0) return 0;
  const rawSteps = toFiniteNumber(steps, 60);
  const count = rawSteps > 0 ? Math.max(1, Math.round(rawSteps)) : 60;
  return Math.max(0.5, total / count);
}

export function simulationDurationSec(totalKm, { steps = 60, intervalMs = 400 } = {}) {
  const total = toFiniteNumber(totalKm, 0);
  const step = simulationStepKm(total, steps);
  if (total <= 0 || step <= 0) return 0;
  const ticks = Math.ceil(total / step);
  return (ticks * Math.max(50, toFiniteNumber(intervalMs, 400))) / 1000;
}

export function advanceKm(currentKm, stepKm, totalKm) {
  const total = Math.max(0, toFiniteNumber(totalKm, 0));
  return clamp(toFiniteNumber(currentKm, 0) + toFiniteNumber(stepKm, 0), 0, total);
}

export function speedKmh(distanceKm, elapsedSec) {
  const distance = toFiniteNumber(distanceKm, 0);
  const seconds = toFiniteNumber(elapsedSec, 0);
  if (distance <= 0 || seconds <= 0) return 0;
  return (distance / seconds) * 3600;
}

export function averageSpeedKmh(traveledKm, elapsedSec) {
  return speedKmh(traveledKm, elapsedSec);
}

export function progressPercent(traveledKm, totalKm) {
  const total = toFiniteNumber(totalKm, 0);
  if (total <= 0) return 0;
  return clamp((toFiniteNumber(traveledKm, 0) / total) * 100, 0, 100);
}

export function remainingKm(totalKm, traveledKm) {
  const total = Math.max(0, toFiniteNumber(totalKm, 0));
  const traveled = clamp(toFiniteNumber(traveledKm, 0), 0, total);
  return Math.max(0, total - traveled);
}

export function remainingTimeSec(remainingDistanceKm, speed) {
  const km = Math.max(0, toFiniteNumber(remainingDistanceKm, 0));
  const kmh = toFiniteNumber(speed, 0);
  if (km <= 0 || kmh <= 0) return 0;
  return (km / kmh) * 3600;
}

export function simulationMultiplier(value) {
  return clamp(toFiniteNumber(value, 1), 1, 4);
}

export function elapsedSec(startedAt, now = Date.now()) {
  const start = toFiniteNumber(startedAt, 0);
  if (!start) return 0;
  return Math.max(0, (toFiniteNumber(now, Date.now()) - start) / 1000);
}

export function activeElapsedSec(startedAt, pausedMs = 0, now = Date.now()) {
  const paused = Math.max(0, toFiniteNumber(pausedMs, 0)) / 1000;
  return Math.max(0, elapsedSec(startedAt, now) - paused);
}

export function gpsIsStale(lastFixAt, now = Date.now(), thresholdMs = GPS_STALE_MS) {
  const last = toFiniteNumber(lastFixAt, 0);
  if (!last) return true;
  return toFiniteNumber(now, Date.now()) - last > Math.max(0, toFiniteNumber(thresholdMs, GPS_STALE_MS));
}
