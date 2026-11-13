import test from "node:test";
import assert from "node:assert/strict";

import {
  GPS_STALE_MS,
  simulationStepKm,
  simulationDurationSec,
  advanceKm,
  speedKmh,
  averageSpeedKmh,
  progressPercent,
  remainingKm,
  remainingTimeSec,
  simulationMultiplier,
  elapsedSec,
  activeElapsedSec,
  gpsIsStale,
} from "../js/tripMath.js";

test("simulationStepKm respeita passos, mínimo e entradas inválidas", () => {
  assert.equal(simulationStepKm(120, 60), 2);
  assert.equal(simulationStepKm(10, 60), 0.5);
  assert.equal(simulationStepKm(0, 60), 0);
  assert.equal(simulationStepKm(-10, 60), 0);
  assert.equal(simulationStepKm("120", "60"), 2);
  assert.equal(simulationStepKm(120, 0), 2);
  assert.equal(simulationStepKm(120, 1000), 0.5);
});

test("simulationDurationSec calcula duração total", () => {
  assert.equal(simulationDurationSec(120, { steps: 60, intervalMs: 400 }), 24);
  assert.equal(simulationDurationSec(10, { steps: 60, intervalMs: 400 }), 8);
  assert.equal(simulationDurationSec(0, { steps: 60, intervalMs: 400 }), 0);
  assert.equal(simulationDurationSec(120, { steps: 60, intervalMs: 10 }), 3);
});

test("advanceKm avança e limita ao total", () => {
  assert.equal(advanceKm(0, 2, 10), 2);
  assert.equal(advanceKm(9, 5, 10), 10);
  assert.equal(advanceKm(5, -2, 10), 3);
  assert.equal(advanceKm(NaN, 2, 10), 2);
  assert.equal(advanceKm(5, 2, 0), 0);
});

test("speedKmh e averageSpeedKmh calculam velocidade média", () => {
  assert.equal(speedKmh(100, 3600), 100);
  assert.equal(speedKmh(50, 1800), 100);
  assert.equal(speedKmh(0, 100), 0);
  assert.equal(speedKmh(100, 0), 0);
  assert.equal(averageSpeedKmh(30, 900), 120);
});

test("progressPercent limita entre 0 e 100", () => {
  assert.equal(progressPercent(50, 100), 50);
  assert.equal(progressPercent(150, 100), 100);
  assert.equal(progressPercent(-10, 100), 0);
  assert.equal(progressPercent(10, 0), 0);
});

test("remainingKm e remainingTimeSec tratam limites e velocidade", () => {
  assert.equal(remainingKm(100, 40), 60);
  assert.equal(remainingKm(100, 120), 0);
  assert.equal(remainingKm(100, -5), 100);
  assert.equal(remainingKm(0, 10), 0);

  assert.equal(remainingTimeSec(100, 100), 3600);
  assert.equal(remainingTimeSec(50, 100), 1800);
  assert.equal(remainingTimeSec(0, 100), 0);
  assert.equal(remainingTimeSec(10, 0), 0);
});

test("simulationMultiplier limita a velocidade entre 1x e 4x", () => {
  assert.equal(simulationMultiplier(2), 2);
  assert.equal(simulationMultiplier("4"), 4);
  assert.equal(simulationMultiplier(0), 1);
  assert.equal(simulationMultiplier(-3), 1);
  assert.equal(simulationMultiplier(99), 4);
  assert.equal(simulationMultiplier("x"), 1);
});

test("elapsedSec e gpsIsStale lidam com relógio e ausência de fix", () => {
  assert.equal(elapsedSec(1000, 61000), 60);
  assert.equal(elapsedSec(0, 61000), 0);
  assert.equal(elapsedSec(61000, 1000), 0);

  assert.equal(gpsIsStale(0), true);
  assert.equal(gpsIsStale(1000, 1000 + GPS_STALE_MS), false);
  assert.equal(gpsIsStale(1000, 1000 + GPS_STALE_MS + 1), true);
  assert.equal(gpsIsStale(1000, 5000, 1000), true);
});

test("activeElapsedSec desconta pausas", () => {
  assert.equal(activeElapsedSec(1000, 0, 61000), 60);
  assert.equal(activeElapsedSec(1000, 15000, 61000), 45);
  assert.equal(activeElapsedSec(1000, 90000, 61000), 0);
  assert.equal(activeElapsedSec(0, 1000, 61000), 0);
});
