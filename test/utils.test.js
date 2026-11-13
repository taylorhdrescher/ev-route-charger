import test from "node:test";
import assert from "node:assert/strict";
import { debounce, distanceKm, formatDuration, chargingEnergyKwh, escapeHtml, sanitizeMapView } from "../js/utils.js";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test("debounce agrupa chamadas e expõe pending/cancel/flush", async () => {
  const calls = [];
  const fn = debounce((value) => calls.push(value), 10);

  fn(1);
  fn(2);
  assert.equal(fn.pending(), true);
  await wait(25);
  assert.deepEqual(calls, [2]);
  assert.equal(fn.pending(), false);

  fn(3);
  fn.cancel();
  await wait(20);
  assert.deepEqual(calls, [2]);

  fn(4);
  fn.flush();
  assert.deepEqual(calls, [2, 4]);
  assert.equal(fn.pending(), false);
});

test("debounce com espera inválida usa zero e mantém o último argumento", async () => {
  const calls = [];
  const fn = debounce((...args) => calls.push(args), -10);
  fn("a", 1);
  fn("b", 2);
  await wait(5);
  assert.deepEqual(calls, [["b", 2]]);
});

test("formatDuration arredonda minutos sem produzir 60 min", () => {
  assert.equal(formatDuration(3599), "1h 00min");
  assert.equal(formatDuration(3594), "1h 00min");
  assert.equal(formatDuration(3540), "59 min");
  assert.equal(formatDuration(60), "1 min");
  assert.equal(formatDuration(-1), "—");
  assert.equal(formatDuration("nope"), "—");
});

test("distanceKm rejeita coordenadas inválidas e calcula pontos válidos", () => {
  assert.equal(distanceKm(200, 0, 0, 0), 0);
  assert.equal(distanceKm(0, 0, 0, 181), 0);
  assert.equal(distanceKm(0, 0, 0, 0), 0);

  const km = distanceKm(0, 0, 0, 1);
  assert.ok(km > 110 && km < 112);
});

test("chargingEnergyKwh limita percentuais e ignora inversão", () => {
  assert.equal(chargingEnergyKwh(50, 20, 80), 30);
  assert.equal(chargingEnergyKwh(50, 80, 20), 0);
  assert.equal(chargingEnergyKwh(50, -10, 120), 50);
  assert.equal(chargingEnergyKwh(50, "x", "y"), 0);
});

test("escapeHtml trata nulos e escapa caracteres perigosos", () => {
  assert.equal(escapeHtml(null), "");
  assert.equal(escapeHtml(undefined), "");
  assert.equal(escapeHtml(`<a href="x">'&'</a>`), "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
});

test("sanitizeMapView valida centro e zoom salvos", () => {
  assert.deepEqual(sanitizeMapView({ lat: "-23.5", lng: "-46.6", zoom: "12" }), {
    lat: -23.5,
    lng: -46.6,
    zoom: 12,
  });
  assert.equal(sanitizeMapView(null), null);
  assert.equal(sanitizeMapView({ lat: 0, lng: 0, zoom: 0 }), null);
  assert.equal(sanitizeMapView({ lat: 0, lng: 0, zoom: 20 }), null);
  assert.equal(sanitizeMapView({ lat: 91, lng: 0, zoom: 12 }), null);
  assert.equal(sanitizeMapView({ lat: 0, lng: 0, zoom: "x" }), null);
});
