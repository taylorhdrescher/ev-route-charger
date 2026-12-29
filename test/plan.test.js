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

// ---- placeStopsWithStations: recuar quando não há posto à frente ----
import { placeStopsWithStations } from "../js/plan.js";

// Rota reta de ~333 km para o norte (3 graus de latitude).
const rotaReta = Array.from({ length: 31 }, (_, i) => [i * 0.1, 0]);
const KM_POR_GRAU = 111.19;

test("placeStopsWithStations para no ponto ideal quando há posto ali", async () => {
  const stops = await placeStopsWithStations({
    coords: rotaReta,
    totalKm: 333,
    firstKm: 240,
    stepKm: 210,
    findStation: async () => ({ name: "Posto" }),
  });
  assert.equal(stops.length, 1);
  assert.equal(stops[0].atKm, 240);
  assert.equal(stops[0].movedBackKm, 0);
});

test("placeStopsWithStations recua pela rota até achar posto", async () => {
  // Só existem postos até o km 170.
  const findStation = async (lat) => (lat * KM_POR_GRAU <= 170 ? { name: "Posto" } : null);
  const stops = await placeStopsWithStations({
    coords: rotaReta,
    totalKm: 333,
    firstKm: 240,
    stepKm: 210,
    findStation,
  });
  assert.equal(stops[0].atKm, 160);
  assert.equal(stops[0].movedBackKm, 80);
  assert.ok(stops[0].station);
});

test("placeStopsWithStations recalcula a próxima parada a partir da recarga real", async () => {
  const findStation = async (lat) => {
    const km = lat * KM_POR_GRAU;
    return km <= 170 || km >= 300 ? { name: "Posto" } : null;
  };
  const stops = await placeStopsWithStations({
    coords: rotaReta,
    totalKm: 600,
    firstKm: 240,
    stepKm: 100,
    findStation,
  });
  // Recarregou no km 160, então a próxima é no km 260 (e não 340),
  // recuando até 220/180... sem posto, fica no 260 marcada sem posto.
  assert.equal(stops[0].atKm, 160);
  assert.equal(stops[1].plannedKm, 260);
  for (let i = 1; i < stops.length; i++) {
    assert.ok(stops[i].atKm - stops[i - 1].atKm <= 100, "nenhum trecho passa do alcance");
  }
});

test("placeStopsWithStations mantém a parada sem posto quando nada aparece", async () => {
  const stops = await placeStopsWithStations({
    coords: rotaReta,
    totalKm: 333,
    firstKm: 240,
    stepKm: 210,
    findStation: async () => null,
  });
  assert.equal(stops.length, 1);
  assert.equal(stops[0].atKm, 240);
  assert.equal(stops[0].station, null);
});

test("placeStopsWithStations não quebra se a busca falhar e respeita cancelamento", async () => {
  const comErro = await placeStopsWithStations({
    coords: rotaReta,
    totalKm: 333,
    firstKm: 240,
    stepKm: 210,
    findStation: async () => {
      throw new Error("rede caiu");
    },
  });
  assert.equal(comErro[0].station, null);

  const cancelado = await placeStopsWithStations({
    coords: rotaReta,
    totalKm: 333,
    firstKm: 240,
    stepKm: 210,
    isCancelled: () => true,
    findStation: async () => ({ name: "Posto" }),
  });
  assert.equal(cancelado, null);
});
