import test from "node:test";
import assert from "node:assert/strict";

import { batteryProfile, pctAtKm } from "../js/journey.js";

test("sem paradas: a bateria cai em linha reta até o destino", () => {
  const p = batteryProfile({ totalKm: 100, startPct: 80, autonomyKm: 400 });
  assert.equal(p.points.length, 2);
  assert.equal(p.arrivalPct, 55);
  assert.equal(p.lowestPct, 55);
  assert.equal(p.emptyAtKm, null);
});

test("com paradas: chega com pouco e sai com a carga de saída", () => {
  const p = batteryProfile({ totalKm: 500, startPct: 80, departPct: 80, autonomyKm: 400, stopsKm: [280] });
  const kinds = p.points.map((x) => x.kind);
  assert.deepEqual(kinds, ["start", "arrive", "depart", "end"]);
  assert.equal(p.points[1].pct, 10);
  assert.equal(p.points[2].pct, 80);
  assert.equal(p.arrivalPct, 25);
  assert.equal(p.lowestPct, 10);
});

test("avisa onde a bateria acabaria se faltar parada", () => {
  const p = batteryProfile({ totalKm: 300, startPct: 50, autonomyKm: 200 });
  assert.equal(p.arrivalPct, 0);
  assert.equal(p.emptyAtKm, 100);
  assert.deepEqual(p.points.map((x) => x.kind), ["start", "empty", "end"]);
});

test("ignora paradas fora da rota, repetidas e fora de ordem", () => {
  const p = batteryProfile({ totalKm: 300, autonomyKm: 400, stopsKm: [200, -5, 100, 100, 999, "x"] });
  assert.deepEqual(p.points.filter((x) => x.kind === "arrive").map((x) => x.km), [100, 200]);
});

test("parada não reduz a carga se ela já está acima da carga de saída", () => {
  const p = batteryProfile({ totalKm: 100, startPct: 100, departPct: 80, autonomyKm: 1000, stopsKm: [10] });
  assert.equal(p.points[2].pct, 99);
});

test("rota vazia devolve perfil vazio", () => {
  assert.deepEqual(batteryProfile({ totalKm: 0 }).points, []);
});

test("pctAtKm interpola entre os pontos", () => {
  const { points } = batteryProfile({ totalKm: 100, startPct: 80, autonomyKm: 100 });
  assert.equal(pctAtKm(points, 0), 80);
  assert.equal(pctAtKm(points, 50), 30);
  assert.equal(pctAtKm(points, 500), 0);
  assert.equal(pctAtKm([], 10), null);
});
