import test from "node:test";
import assert from "node:assert/strict";

import {
  pendingStops,
  nextStop,
  stopEtaSeconds,
  planStats,
  planWarnings,
  planStatusText,
} from "../js/plan.js";

const results = [
  { n: 1, atKm: 100, station: { name: "A" }, chargeMin: 30, energyKwh: 20, detourKm: 0, onRoute: true, free: false },
  { n: 2, atKm: 220, station: { name: "B" }, chargeMin: 25, energyKwh: 18, detourKm: 1.5, onRoute: false, free: true },
  { n: 3, atKm: 340, station: null, chargeMin: null, energyKwh: null, detourKm: 0, onRoute: false },
];

test("pendingStops e nextStop ignoram paradas passadas e sem recarga", () => {
  assert.deepEqual(pendingStops(results, 0).map((s) => s.n), [1, 2]);
  assert.equal(nextStop(results, 0).n, 1);
  assert.equal(nextStop(results, 150).n, 2);
  assert.equal(nextStop(results, 999), null);
  assert.deepEqual(pendingStops(null, 0), []);
});

test("stopEtaSeconds calcula tempo proporcional até a parada", () => {
  assert.equal(stopEtaSeconds({ atKm: 100 }, { traveledKm: 0, totalKm: 200, totalTime: 7200 }), 3600);
  assert.equal(stopEtaSeconds({ atKm: 100 }, { traveledKm: 100, totalKm: 200, totalTime: 7200 }), 0);
  assert.equal(stopEtaSeconds({ atKm: 100 }, { traveledKm: 200, totalKm: 200, totalTime: 7200 }), 0);
  assert.equal(stopEtaSeconds(null, { totalKm: 200, totalTime: 7200 }), null);
  assert.equal(stopEtaSeconds({ atKm: "x" }, { totalKm: 200, totalTime: 7200 }), null);
  assert.equal(stopEtaSeconds({}, { totalKm: 200, totalTime: 7200 }), null);
  assert.equal(stopEtaSeconds({ atKm: 100 }, { totalKm: 0, totalTime: 7200 }), null);
});

test("planStats agrega paradas, desvio, recarga e custos", () => {
  const stats = planStats(results, {
    totalKm: 400,
    kwh: 60,
    autonomy: 300,
    pricePerKwh: 2,
  });

  assert.equal(stats.total, 3);
  assert.equal(stats.withStation, 2);
  assert.equal(stats.missing, 1);
  assert.equal(stats.onRoute, 1);
  assert.equal(stats.detourKm, 1.5);
  assert.equal(stats.chargeMin, 55);
  assert.equal(stats.chargeKwh, 38);
  assert.equal(stats.chargeCost, 40);
  assert.equal(stats.energyKwh, 80);
  assert.equal(stats.energyCost, 160);
  assert.equal(stats.totalCost, 200);
  assert.equal(stats.maxLegKm, 180);
});

test("planStats ignora paradas sem recarga ao dividir os trechos", () => {
  const stats = planStats(
    [
      { n: 1, atKm: 100, station: null, chargeMin: null },
      { n: 2, atKm: 200, station: { name: "B" }, chargeMin: 0 },
      { n: 3, atKm: 300, station: { name: "C" }, chargeMin: 10 },
    ],
    { totalKm: 400 }
  );

  assert.equal(stats.maxLegKm, 300);
});

test("planStats lida com lista vazia e dados inválidos", () => {
  const stats = planStats([], { totalKm: 100, kwh: 50, autonomy: 250, pricePerKwh: 1 });
  assert.equal(stats.total, 0);
  assert.equal(stats.maxLegKm, 100);
  assert.equal(stats.energyKwh, 20);
  assert.equal(stats.totalCost, 20);
});

test("planWarnings aponta trecho, bateria, postos e desvio", () => {
  const warnings = planWarnings({
    maxLegKm: 300,
    usefulRangeKm: 240,
    arrivalPct: 5,
    arrivePct: 10,
    missing: 2,
    detourKm: 12,
    maxDetourKm: 10,
    stops: 2,
  });

  assert.equal(warnings.length, 4);
  assert.ok(warnings[0].includes("maior trecho"));
  assert.ok(warnings[1].includes("bateria na chegada"));
  assert.ok(warnings[2].includes("sem posto"));
  assert.ok(warnings[3].includes("desvio total"));
});

test("planWarnings avisa quando não há paradas e planStatusText resume", () => {
  assert.deepEqual(planWarnings({ stops: 0 }), ["nenhuma parada planejada"]);

  const stats = planStats(results, { totalKm: 400, kwh: 60, autonomy: 300, pricePerKwh: 2 });
  assert.ok(planStatusText(stats).includes("3 parada(s)"));
  assert.ok(planStatusText(stats, ["alerta"]).includes("alerta"));
  assert.equal(planStatusText(null), "Nenhuma parada planejada.");
});
