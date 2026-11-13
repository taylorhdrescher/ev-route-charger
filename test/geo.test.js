import test from "node:test";
import assert from "node:assert/strict";

import { buildRouteIndex, nearestOnRoute, planStops, viaPointsFromStops, reprojectStops, legDistances, pointAtKm, stationsNearRoute } from "../js/geo.js";

const KM_PER_DEG_LNG = 111.1949;

test("buildRouteIndex acumula distância ao longo das coordenadas", () => {
  const index = buildRouteIndex([
    [0, 0],
    [0, 0.01],
    [0, 0.02],
  ]);

  assert.equal(index.cumulative.length, 3);
  assert.equal(index.cumulative[0], 0);
  assert.ok(Math.abs(index.totalKm - 0.02 * KM_PER_DEG_LNG) < 0.01, `total ${index.totalKm}`);
});

test("nearestOnRoute projeta ponto no meio do primeiro segmento", () => {
  const index = buildRouteIndex([
    [0, 0],
    [0, 0.01],
    [0, 0.02],
  ]);

  const near = nearestOnRoute(index, 0.0009, 0.005);
  assert.ok(near.traveledKm > 0.5 && near.traveledKm < 0.62, `traveled ${near.traveledKm}`);
  assert.ok(near.offRouteKm > 0.09 && near.offRouteKm < 0.11, `off ${near.offRouteKm}`);
});

test("nearestOnRoute projeta ponto no segundo segmento", () => {
  const index = buildRouteIndex([
    [0, 0],
    [0, 0.01],
    [0, 0.02],
  ]);

  const near = nearestOnRoute(index, 0, 0.015);
  assert.ok(near.traveledKm > 1.6 && near.traveledKm < 1.73, `traveled ${near.traveledKm}`);
  assert.ok(near.offRouteKm < 0.01, `off ${near.offRouteKm}`);
});

test("nearestOnRoute usa dica (janela) e acerta ponto no fim", () => {
  const coords = [];
  for (let i = 0; i <= 200; i++) coords.push([0, i * 0.001]);
  const index = buildRouteIndex(coords);

  const near = nearestOnRoute(index, 0, 0.15, 150);
  const expected = 150 * 0.001 * KM_PER_DEG_LNG;
  assert.ok(Math.abs(near.traveledKm - expected) < 0.02, `traveled ${near.traveledKm}`);
  assert.ok(near.offRouteKm < 0.01);
});

test("nearestOnRoute cai para varredura completa quando longe da dica", () => {
  const coords = [];
  for (let i = 0; i <= 200; i++) coords.push([0, i * 0.001]);
  const index = buildRouteIndex(coords);

  const near = nearestOnRoute(index, 5, 0.15, 150);
  assert.ok(near.offRouteKm > 500, `off ${near.offRouteKm}`);
});

test("planStops não cria paradas quando o alcance cobre a rota", () => {
  const coords = [
    [0, 0],
    [0, 1],
  ];
  const totalKm = KM_PER_DEG_LNG;
  assert.deepEqual(planStops({ coords, totalKm, autonomyKm: 300, usefulRangeKm: 240 }), []);
});

test("planStops usa os percentuais de carga para espaçar paradas", () => {
  const coords = [
    [0, 0],
    [0, 6.3],
  ];
  const totalKm = 6.3 * KM_PER_DEG_LNG;
  const base = { coords, totalKm, autonomyKm: 300, usefulRangeKm: 240 };

  const three = planStops({ ...base, arrivePct: 10, departPct: 80 });
  assert.equal(three.length, 3);
  assert.ok(Math.abs(three[0].atKm - 240) < 0.01);
  assert.ok(Math.abs(three[1].atKm - 450) < 0.01);

  const two = planStops({ ...base, arrivePct: 10, departPct: 100 });
  assert.equal(two.length, 2);
  assert.ok(Math.abs(two[1].atKm - 510) < 0.01);
});

test("nearestOnRoute lida com rota ausente ou de um ponto", () => {
  assert.equal(nearestOnRoute(null, 0, 0).offRouteKm, Infinity);
  assert.equal(nearestOnRoute({ coords: [] }, 0, 0).traveledKm, 0);

  const single = buildRouteIndex([[0, 0]]);
  const near = nearestOnRoute(single, 0.001, 0);
  assert.equal(near.traveledKm, 0);
  assert.ok(near.offRouteKm > 0.1);
});

test("viaPointsFromStops pega só os postos, na ordem das paradas", () => {
  const results = [
    { n: 1, station: { lat: 1, lon: 2 } },
    { n: 2, station: null },
    { n: 3, station: { lat: 3, lon: 4 } },
  ];

  assert.deepEqual(viaPointsFromStops(results), [
    { lat: 1, lng: 2 },
    { lat: 3, lng: 4 },
  ]);
  assert.deepEqual(viaPointsFromStops(null), []);
});

test("reprojectStops posiciona a parada sobre a rota via", () => {
  const coords = [
    [0, 0],
    [0, 0.01],
    [0, 0.02],
  ];
  const results = [{ n: 1, atKm: 0.5, station: { lat: 0, lon: 0.01 } }];

  const out = reprojectStops(results, coords);
  assert.equal(out[0].onRoute, true);
  assert.ok(Math.abs(out[0].atKm - 0.01 * KM_PER_DEG_LNG) < 0.01, `atKm ${out[0].atKm}`);
  assert.equal(out[0].lat, 0);
  assert.equal(out[0].lng, 0.01);
});

test("reprojectStops mantém parada fora da rota no ponto planejado", () => {
  const coords = [
    [0, 0],
    [0, 0.02],
  ];
  const results = [{ n: 1, lat: 0, lng: 0.01, station: { lat: 0.1, lon: 0.01 } }];

  const out = reprojectStops(results, coords);
  assert.equal(out[0].onRoute, false);
  assert.equal(out[0].lat, 0);
  assert.equal(out[0].lng, 0.01);
});

test("legDistances divide a rota em trechos entre paradas", () => {
  assert.deepEqual(legDistances(443, [240]), [240, 203]);
  assert.deepEqual(legDistances(443, [240, 450]), [240, 203]);
  assert.deepEqual(legDistances(100, []), [100]);
  assert.deepEqual(legDistances(100, [0, 100, 50]), [50, 50]);
  assert.deepEqual(legDistances(0, [10]), [0]);
});

test("pointAtKm interpola no início, meio e fim da rota", () => {
  const coords = [
    [0, 0],
    [0, 0.01],
    [0, 0.02],
  ];
  const totalKm = 0.02 * KM_PER_DEG_LNG;

  assert.deepEqual(pointAtKm(coords, 0), { lat: 0, lng: 0 });

  const mid = pointAtKm(coords, totalKm / 2);
  assert.ok(Math.abs(mid.lng - 0.01) < 0.001, `lng ${mid.lng}`);

  const end = pointAtKm(coords, totalKm * 2);
  assert.ok(Math.abs(end.lng - 0.02) < 0.0001, `lng ${end.lng}`);
});

test("pointAtKm lida com rota ausente ou de um ponto", () => {
  assert.equal(pointAtKm(null, 1), null);
  assert.equal(pointAtKm([], 1), null);
  assert.deepEqual(pointAtKm([[1, 2]], 5), { lat: 1, lng: 2 });
});

test("stationsNearRoute mantém postos dentro do desvio máximo", () => {
  const index = buildRouteIndex([
    [0, 0],
    [0, 0.02],
  ]);
  const stations = [
    { name: "na rota", lat: 0, lon: 0.01 },
    { name: "perto", lat: 0.01, lon: 0.01 },
    { name: "longe", lat: 0.05, lon: 0.01 },
    { name: "inválido", lat: null, lon: 0.01 },
  ];

  const near = stationsNearRoute(stations, index, 2);
  assert.deepEqual(near.map((s) => s.name), ["na rota", "perto"]);
  assert.deepEqual(stationsNearRoute(stations, null, 2), []);
});

test("buildRouteIndex lida com entradas ausentes ou vazias", () => {
  assert.deepEqual(buildRouteIndex(null), { coords: [], cumulative: [0], totalKm: 0 });
  assert.deepEqual(buildRouteIndex([]), { coords: [], cumulative: [0], totalKm: 0 });
  assert.equal(buildRouteIndex([[0, 0]]).totalKm, 0);
});

test("pointAtKm clampa distância negativa e rejeita NaN", () => {
  const coords = [
    [0, 0],
    [0, 0.01],
  ];
  assert.deepEqual(pointAtKm(coords, -5), { lat: 0, lng: 0 });
  assert.equal(pointAtKm(coords, NaN), null);
  assert.equal(pointAtKm("x", 1), null);
});

test("planStops respeita o limite máximo de paradas", () => {
  const coords = [
    [0, 0],
    [0, 10],
  ];
  const stops = planStops({
    coords,
    totalKm: 1111,
    autonomyKm: 300,
    usefulRangeKm: 240,
    arrivePct: 10,
    departPct: 80,
    maxStops: 2,
  });
  assert.equal(stops.length, 2);
});

test("nearestOnRoute rejeita coordenadas inválidas", () => {
  const index = buildRouteIndex([
    [0, 0],
    [0, 0.02],
  ]);
  assert.equal(nearestOnRoute(index, NaN, 0).offRouteKm, Infinity);
  assert.equal(nearestOnRoute(index, 0, 999).offRouteKm, Infinity);
});

test("buildRouteIndex descarta coordenadas inválidas sem quebrar", () => {
  const index = buildRouteIndex([
    [0, 0],
    null,
    [0, 0.01],
    [200, 0],
    { lat: 0, lng: 0.02 },
    { lat: "x", lng: 0 },
  ]);

  assert.equal(index.coords.length, 3);
  assert.equal(index.cumulative.length, 3);
  assert.ok(index.totalKm > 0);
  assert.deepEqual(buildRouteIndex([null, [999, 0]]), {
    coords: [],
    cumulative: [0],
    totalKm: 0,
  });
});

test("pointAtKm rejeita rotas sem coordenadas válidas", () => {
  assert.equal(pointAtKm([null, [200, 0]], 1), null);
  assert.deepEqual(pointAtKm([[0, 0], null, [0, 0.01]], 0), { lat: 0, lng: 0 });
});

test("planStops ignora alcance util invalido ou zero", () => {
  const coords = [
    [0, 0],
    [0, 10],
  ];
  const base = { coords, totalKm: 1000, autonomyKm: 300, arrivePct: 10, departPct: 80 };
  assert.deepEqual(planStops({ ...base, usefulRangeKm: 0 }), []);
  assert.deepEqual(planStops({ ...base, usefulRangeKm: NaN }), []);
});

test("viaPointsFromStops ignora postos fora dos limites", () => {
  const results = [
    { station: { lat: 200, lon: 0 } },
    { station: { lat: 0, lon: 0.01 } },
    { station: { lat: 0, lon: "x" } },
  ];
  assert.deepEqual(viaPointsFromStops(results), [{ lat: 0, lng: 0.01 }]);
});

test("reprojectStops não expõe Infinity para posto inválido", () => {
  const out = reprojectStops([{ n: 1, atKm: 3, station: { lat: null, lon: 0 } }], [
    [0, 0],
    [0, 0.01],
  ]);

  assert.equal(out[0].onRoute, false);
  assert.equal(out[0].atKm, 3);
  assert.equal("detourKm" in out[0], false);
});
