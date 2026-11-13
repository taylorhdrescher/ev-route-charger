import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";

globalThis.localStorage = (() => {
  const store = new Map();
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
    clear: () => store.clear(),
  };
})();

import {
  distanceKm,
  coordLat,
  coordLng,
  escapeHtml,
  clamp,
  toFiniteNumber,
  isValidLatLng,
  formatDistance,
  formatDuration,
  formatEta,
  formatBRL,
  formatBytes,
  chargingEnergyKwh,
  chargingMinutes,
  stopCostBRL,
  estimateBatteryPct,
  energyForDistance,
  effectiveChargePower,
  tripTotals,
} from "../js/utils.js";
import { filterStations, searchStations, sortStations, stationPopupHtml } from "../js/stations.js";
import { buildRouteIndex } from "../js/geo.js";
import { getFavorites, addFavorite, removeFavorite, shortLabel } from "../js/favorites.js";
import { ALERT_TYPES, addAlert, getActiveAlerts, removeAlert, nearestAlert, speakText } from "../js/alerts.js";
import { saveLastDestination, getLastDestination, clearLastDestination, addRecentDestination, getRecentDestinations, clearRecentDestinations } from "../js/session.js";
import { exportData, importData, clearAllData, storageUsageBytes, summarizeBackup, describeBackup, DATA_VERSION } from "../js/data.js";
import { buildShareUrl, buildShareText, parseShareParams } from "../js/share.js";
import { getTrips, addTrip, clearTrips } from "../js/history.js";
import { parseCoords } from "../js/coords.js";

beforeEach(() => {
  globalThis.localStorage.clear();
});

test("formatEta mostra a data quando a chegada é em outro dia", () => {
  const now = new Date(2026, 0, 1, 23, 0, 0).getTime();

  const sameDay = formatEta(30 * 60, now);
  const nextDay = formatEta(3 * 3600, now);

  assert.ok(!sameDay.includes("/"), sameDay);
  assert.ok(nextDay.includes("/"), nextDay);
  assert.equal(formatEta(Infinity, now), "—");
});

test("distanceKm calcula São Paulo -> Rio de Janeiro (grande círculo)", () => {
  const km = distanceKm(-23.5505, -46.6333, -22.9068, -43.1729);
  assert.ok(km > 350 && km < 370, `distância inesperada: ${km}`);
});

test("coordLat/coordLng aceitam array e objeto", () => {
  assert.equal(coordLat([-23.5, -46.6]), -23.5);
  assert.equal(coordLng([-23.5, -46.6]), -46.6);
  assert.equal(coordLat({ lat: 1, lng: 2 }), 1);
  assert.equal(coordLng({ lat: 1, lng: 2 }), 2);
});

test("escapeHtml neutraliza caracteres perigosos", () => {
  assert.equal(escapeHtml('<a href="x">&\'</a>'), "&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;");
});

test("formatDistance alterna km e metros", () => {
  assert.equal(formatDistance(6200), "6.2 km");
  assert.equal(formatDistance(800), "800 m");
});

test("formatDuration formata horas e minutos", () => {
  assert.equal(formatDuration(3600), "1h 00min");
  assert.equal(formatDuration(720), "12 min");
});

test("formatBRL usa moeda brasileira", () => {
  const out = formatBRL(37.8);
  assert.ok(out.includes("37,80"), out);
  assert.ok(out.includes("R$"), out);
});

test("energia e tempo de recarga (45 kWh, 120 kW)", () => {
  assert.equal(chargingEnergyKwh(45), 31.5);
  assert.equal(chargingMinutes(45, 120), 16);
});

test("energia/tempo de recarga respeitam percentuais configurados", () => {
  assert.equal(chargingEnergyKwh(45, 20, 90), 31.5);
  assert.equal(chargingEnergyKwh(45, 10, 100), 40.5);
  assert.equal(chargingMinutes(45, 50, 10, 100), 49);
});

test("stopCostBRL soma custo, zera grátis e sem energia", () => {
  assert.equal(stopCostBRL({ energyKwh: 31.5, free: false }, 1.2), 37.8);
  assert.equal(stopCostBRL({ energyKwh: 31.5, free: true }, 1.2), 0);
  assert.equal(stopCostBRL({ free: false }, 1.2), 0);
});

test("estimateBatteryPct consome por trecho e reinicia na parada", () => {
  const base = {
    totalKm: 450,
    stopsKm: [150, 300],
    startPct: 80,
    departPct: 80,
    kwh: 60,
    autonomy: 300,
  };

  assert.equal(estimateBatteryPct({ ...base, traveledKm: 0 }), 80);
  assert.ok(Math.abs(estimateBatteryPct({ ...base, traveledKm: 75 }) - 55) < 0.01);
  assert.ok(Math.abs(estimateBatteryPct({ ...base, traveledKm: 150 }) - 80) < 0.01);
  assert.ok(Math.abs(estimateBatteryPct({ ...base, traveledKm: 225 }) - 55) < 0.01);
  assert.equal(estimateBatteryPct({ ...base, traveledKm: 450 }), 30);
});

test("filterStations filtra por potência e conector", () => {
  const stations = [
    { connectors: ["ccs", "chademo"], power: 150 },
    { connectors: ["type2"], power: 22 },
    { connectors: ["tesla_supercharger"], power: 250 },
    { connectors: [], power: null },
  ];

  assert.equal(filterStations(stations, { minPower: 50 }).length, 2);
  assert.equal(filterStations(stations, { connector: "ccs" }).length, 1);
  assert.equal(filterStations(stations, { connector: "tesla" }).length, 1);
  assert.equal(filterStations(stations, { connector: "ac" }).length, 0);
  assert.equal(filterStations(stations, { connector: "ccs", minPower: 100 }).length, 1);
});

test("searchStations filtra por nome/operador sem acento", () => {
  const stations = [
    { name: "Eletroposto Graal", operator: "Graal" },
    { name: "Shell Recharge", operator: "Shell" },
    { name: "Posto Ipiranga", operator: "" },
  ];

  assert.equal(searchStations(stations, "graal").length, 1);
  assert.equal(searchStations(stations, "ÍPIR").length, 1);
  assert.equal(searchStations(stations, "").length, 3);
  assert.equal(searchStations(stations, "zzz").length, 0);
});

test("favoritos: adiciona, evita duplicata e remove", () => {
  const first = addFavorite({ label: "Praia Grande, Santos - SP", lat: -24.0, lng: -46.4 });
  assert.equal(first.duplicate, false);
  assert.equal(first.favorite.name, "Praia Grande");
  assert.equal(getFavorites().length, 1);

  const dupe = addFavorite({ label: "Praia Grande, Santos - SP", lat: -24.0, lng: -46.4 });
  assert.equal(dupe.duplicate, true);
  assert.equal(getFavorites().length, 1);

  removeFavorite(first.favorite.id);
  assert.equal(getFavorites().length, 0);
});

test("shortLabel usa o trecho antes da primeira vírgula", () => {
  assert.equal(shortLabel("Rio de Janeiro, RJ, Brasil"), "Rio de Janeiro");
  assert.equal(shortLabel(""), "Destino");
});

test("session salva, valida e limpa a última rota", () => {
  assert.equal(getLastDestination(), null);

  assert.equal(saveLastDestination({ lat: 1, lng: 2, label: "  " }), false);
  assert.equal(saveLastDestination({ lat: -23.5, lng: -46.6, label: "Rio de Janeiro" }), true);

  const saved = getLastDestination();
  assert.equal(saved.label, "Rio de Janeiro");
  assert.equal(saved.lat, -23.5);
  assert.equal(saved.lng, -46.6);

  clearLastDestination();
  assert.equal(getLastDestination(), null);
});

test("exportData/importData fazem backup e restauram chaves", () => {
  localStorage.setItem("evrc.prefs", JSON.stringify({ carId: "model-3", battery: 50 }));
  localStorage.setItem("evrc.favorites", JSON.stringify([{ id: "1", lat: 1, lng: 2 }]));

  const payload = exportData();
  assert.equal(payload.app, "ev-route-charger");
  assert.equal(payload.data["evrc.prefs"].carId, "model-3");

  localStorage.clear();
  assert.equal(localStorage.getItem("evrc.prefs"), null);

  const result = importData(payload);
  assert.equal(result.ok, true);
  assert.equal(result.count, 2);
  assert.equal(JSON.parse(localStorage.getItem("evrc.prefs")).battery, 50);
  assert.equal(JSON.parse(localStorage.getItem("evrc.favorites")).length, 1);
});

test("importData rejeita arquivo inválido", () => {
  assert.equal(importData(null).ok, false);
  assert.equal(importData({ foo: 1 }).ok, false);
  assert.equal(importData({ data: {} }).ok, false);
});

test("exportData usa versão atual e summarizeBackup conta os blocos", () => {
  localStorage.setItem(
    "evrc.favorites",
    JSON.stringify([
      { id: "1", lat: 0, lng: 0 },
      { id: "2", lat: 1, lng: 1 },
    ])
  );
  localStorage.setItem("evrc.prefs", JSON.stringify({ carId: "model-3" }));

  const payload = exportData();
  assert.equal(payload.version, DATA_VERSION);

  const summary = summarizeBackup(payload);
  assert.equal(summary.total, 3);
  assert.equal(summary.counts["evrc.favorites"], 2);
  assert.equal(summary.counts["evrc.prefs"], 1);
  assert.equal(summarizeBackup(null), null);
  assert.ok(describeBackup(summary).includes("2 favorito(s)"));
  assert.ok(describeBackup(summary).includes("preferências"));
  assert.ok(describeBackup(summary).includes(`versão ${DATA_VERSION}`));
  assert.equal(describeBackup(null), "Backup inválido.");
});

test("importData rejeita versão futura e substitui quando merge=false", () => {
  const future = importData({
    app: "ev-route-charger",
    version: DATA_VERSION + 1,
    data: { "evrc.prefs": { carId: "model-3" } },
  });
  assert.equal(future.ok, false);
  assert.ok(future.error.includes("mais nova"));

  localStorage.setItem("evrc.favorites", JSON.stringify([{ id: "antigo" }]));
  localStorage.setItem("evrc.prefs", JSON.stringify({ carId: "onix-ev" }));

  const replaced = importData(
    {
      app: "ev-route-charger",
      version: 1,
      data: { "evrc.prefs": { carId: "model-3" } },
    },
    { merge: false }
  );

  assert.equal(replaced.ok, true);
  assert.equal(JSON.parse(localStorage.getItem("evrc.prefs")).carId, "model-3");
  assert.equal(localStorage.getItem("evrc.favorites"), null);
});

test("alertas: cria, lista, encontra próximo e remove", () => {
  assert.equal(Object.keys(ALERT_TYPES).length, 8);

  const alert = addAlert({ type: "radar", lat: -23.55, lng: -46.63 });
  assert.ok(alert.expiresAt > Date.now());
  assert.equal(getActiveAlerts().length, 1);

  const near = nearestAlert(-23.551, -46.631, 2);
  assert.ok(near);
  assert.equal(near.alert.id, alert.id);

  removeAlert(alert.id);
  assert.equal(getActiveAlerts().length, 0);
  assert.equal(nearestAlert(-23.55, -46.63, 2), null);
});

test("alertas expirados são descartados e tipo inválido é ignorado", () => {
  const now = Date.now();
  localStorage.setItem(
    "evrc.alerts",
    JSON.stringify([
      { id: "old", type: "radar", lat: 0, lng: 0, createdAt: now - 10000, expiresAt: now - 1000 },
      { id: "new", type: "radar", lat: 0, lng: 0, createdAt: now, expiresAt: now + 60000 },
    ])
  );

  const active = getActiveAlerts();
  assert.equal(active.length, 1);
  assert.equal(active[0].id, "new");
  assert.equal(JSON.parse(localStorage.getItem("evrc.alerts")).length, 1);

  assert.equal(addAlert({ type: "inexistente", lat: 0, lng: 0 }), null);
});

test("speakText retorna false sem suporte a voz", () => {
  assert.equal(speakText("Teste"), false);
});

test("rotas recentes guardam até 5 destinos, sem duplicatas", () => {
  clearRecentDestinations();
  assert.deepEqual(getRecentDestinations(), []);

  for (let i = 0; i < 7; i += 1) {
    addRecentDestination({ lat: i, lng: i, label: `Destino ${i}` });
  }

  const list = getRecentDestinations();
  assert.equal(list.length, 5);
  assert.equal(list[0].label, "Destino 6");
  assert.equal(list[4].label, "Destino 2");

  addRecentDestination({ lat: 6, lng: 6, label: "Destino 6" });
  const again = getRecentDestinations();
  assert.equal(again.length, 5);
  assert.equal(again[0].label, "Destino 6");

  assert.equal(addRecentDestination({ lat: 1, lng: 1, label: "   " }).length, 5);

  clearRecentDestinations();
  assert.deepEqual(getRecentDestinations(), []);
});

test("buildShareUrl/parseShareParams fazem ida e volta", () => {
  const dest = { lat: -23.55, lng: -46.63, label: "São Paulo, SP" };
  const url = buildShareUrl(dest, "https://app.example/ev/");

  assert.ok(url.startsWith("https://app.example/ev/"));
  assert.deepEqual(parseShareParams(new URL(url).search), dest);
});

test("parseShareParams rejeita links incompletos ou inválidos", () => {
  assert.equal(parseShareParams(""), null);
  assert.equal(parseShareParams("?lat=1"), null);
  assert.equal(parseShareParams("?lat=abc&lng=2&label=X"), null);
  assert.equal(parseShareParams("?lat=1&lng=2"), null);
  assert.equal(parseShareParams("?lat=200&lng=2&label=X"), null);
});

test("histórico de viagens guarda as últimas 10 e limpa", () => {
  clearTrips();
  assert.deepEqual(getTrips(), []);

  for (let i = 0; i < 12; i += 1) {
    addTrip({
      label: `Viagem ${i}`,
      distanceKm: i,
      durationSec: 600,
      energyKwh: 1.5,
      costBRL: 2.5,
    });
  }

  const trips = getTrips();
  assert.equal(trips.length, 10);
  assert.equal(trips[0].label, "Viagem 11");
  assert.equal(trips[9].label, "Viagem 2");
  assert.equal(trips[0].distanceKm, 11);

  clearTrips();
  assert.deepEqual(getTrips(), []);
});

test("dados corrompidos no localStorage viram listas vazias", () => {
  localStorage.setItem("evrc.recent", "{not json");
  localStorage.setItem("evrc.trips", "{not json");

  assert.deepEqual(getRecentDestinations(), []);
  assert.deepEqual(getTrips(), []);
});

test("parseCoords aceita formatos comuns e rejeita inválidos", () => {
  assert.deepEqual(parseCoords("-23.55, -46.63"), { lat: -23.55, lng: -46.63 });
  assert.deepEqual(parseCoords("10;20"), { lat: 10, lng: 20 });
  assert.deepEqual(parseCoords("  1.5 2.5  "), { lat: 1.5, lng: 2.5 });
  assert.equal(parseCoords("São Paulo"), null);
  assert.equal(parseCoords("91, 0"), null);
  assert.equal(parseCoords("0, 181"), null);
  assert.equal(parseCoords(""), null);
});

test("alertas próximos e do mesmo tipo não são duplicados", () => {
  const first = addAlert({ type: "policia", lat: -23.55, lng: -46.63 });
  const same = addAlert({ type: "policia", lat: -23.5501, lng: -46.6301 });
  const otherType = addAlert({ type: "radar", lat: -23.5501, lng: -46.6301 });
  const far = addAlert({ type: "policia", lat: -23.56, lng: -46.64 });

  assert.equal(same.id, first.id);
  assert.notEqual(otherType.id, first.id);
  assert.notEqual(far.id, first.id);
  assert.equal(getActiveAlerts().length, 3);
});

test("histórico guarda coordenadas do destino quando disponíveis", () => {
  clearTrips();
  addTrip({ label: "Com coords", distanceKm: 10, lat: -23.5, lng: -46.6 });
  addTrip({ label: "Sem coords", distanceKm: 20 });

  const [without, withCoords] = getTrips();
  assert.equal(withCoords.lat, -23.5);
  assert.equal(withCoords.lng, -46.6);
  assert.equal(without.lat, null);
  assert.equal(without.lng, null);
});

test("formatDistance e formatDuration cobrem limites", () => {
  assert.equal(formatDistance(0), "0 m");
  assert.equal(formatDistance(999), "999 m");
  assert.equal(formatDistance(1000), "1.0 km");
  assert.equal(formatDuration(0), "0 min");
  assert.equal(formatDuration(59), "1 min");
  assert.equal(formatDuration(5400), "1h 30min");
});

test("formatBRL retorna travessão para valores inválidos", () => {
  assert.equal(formatBRL(Infinity), "—");
  assert.equal(formatBRL("abc"), "—");
  assert.ok(formatBRL(null).includes("0,00"));
});

test("estimateBatteryPct trata autonomia inválida, negativo e paradas fora da rota", () => {
  assert.equal(
    estimateBatteryPct({ traveledKm: 0, totalKm: 100, startPct: 80, autonomy: 300 }),
    80
  );
  assert.equal(
    estimateBatteryPct({ traveledKm: -10, totalKm: 100, startPct: 80, autonomy: 300 }),
    80
  );
  assert.equal(
    estimateBatteryPct({ traveledKm: 50, totalKm: 100, startPct: 80, autonomy: 0 }),
    0
  );
  const noValidStops = estimateBatteryPct({
    traveledKm: 50,
    totalKm: 100,
    stopsKm: [0, 100, 150],
    startPct: 80,
    departPct: 80,
    autonomy: 300,
  });
  assert.ok(Math.abs(noValidStops - 63.3333) < 0.001);
});

test("filterStations respeita somente recarga gratuita", () => {
  const stations = [
    { name: "Grátis", fee: "Grátis", power: 22, connectors: ["type2"] },
    { name: "Pago", fee: "Cobrança", power: 50, connectors: ["ccs"] },
    { name: "Sem info", fee: "", power: 7, connectors: ["type2"] },
  ];

  assert.equal(filterStations(stations, { freeOnly: true }).length, 1);
  assert.equal(filterStations(stations, { freeOnly: true })[0].name, "Grátis");
});

test("searchStations exige todos os termos da busca", () => {
  const stations = [
    { name: "Eletroposto Graal", operator: "Graal" },
    { name: "Graal Rodovia", operator: "Outro" },
    { name: "Shell Recharge", operator: "Shell" },
  ];

  assert.equal(searchStations(stations, "graal rodovia").length, 1);
  assert.equal(searchStations(stations, "graal rodovia")[0].name, "Graal Rodovia");
  assert.equal(searchStations(stations, "  graal   ").length, 2);
});

test("filterStations respeita somente postos abertos 24h", () => {
  const stations = [
    { name: "24h", status: "24h" },
    { name: "Horário", status: "" },
  ];

  assert.equal(filterStations(stations, { open24h: true }).length, 1);
  assert.equal(filterStations(stations, { open24h: true })[0].name, "24h");
});

test("buildShareText inclui distância e chegada quando disponíveis", () => {
  assert.equal(
    buildShareText({ label: "Rio", distanceText: "400 km", etaText: "14:30" }),
    "Rota até Rio · 400 km · chegada 14:30"
  );
  assert.equal(buildShareText({ label: "Rio" }), "Rota até Rio");
  assert.equal(buildShareText({}), "Rota até destino");
});

test("exportData inclui o estado do mapa e importData valida o app", () => {
  localStorage.setItem("evrc.mapView", JSON.stringify({ lat: 1, lng: 2, zoom: 10 }));

  const payload = exportData();
  assert.ok(payload.data["evrc.mapView"]);

  const wrong = importData({ app: "outro-app", data: { "evrc.prefs": { carId: "x" } } });
  assert.equal(wrong.ok, false);
  assert.ok(wrong.error.includes("outro aplicativo"));

  localStorage.clear();
  const result = importData(payload);
  assert.equal(result.ok, true);
  assert.equal(JSON.parse(localStorage.getItem("evrc.mapView")).zoom, 10);
});

test("clearAllData remove todas as chaves do app", () => {
  localStorage.setItem("evrc.prefs", "{}");
  localStorage.setItem("evrc.trips", "[]");
  localStorage.setItem("evrc.lastRoute", "{}");

  clearAllData();

  assert.equal(localStorage.getItem("evrc.prefs"), null);
  assert.equal(localStorage.getItem("evrc.trips"), null);
  assert.equal(localStorage.getItem("evrc.lastRoute"), null);
});

test("nearestAlert respeita o raio informado", () => {
  addAlert({ type: "radar", lat: 0, lng: 0.0135 });

  assert.equal(nearestAlert(0, 0, 1), null);
  const near = nearestAlert(0, 0, 2);
  assert.ok(near);
  assert.ok(near.km > 1.4 && near.km < 1.6, String(near.km));
});

test("sortStations ordena por distância, potência, nome e grátis", () => {
  const userPos = { lat: 0, lng: 0 };
  const list = [
    { name: "B", power: 50, fee: "Cobrança", lat: 0, lon: 0.02 },
    { name: "A", power: 150, fee: "Grátis", lat: 0, lon: 0.01 },
    { name: "C", power: 22, fee: "Grátis", lat: 0, lon: 0.03 },
  ];

  assert.deepEqual(sortStations(list, "power").map((s) => s.name), ["A", "B", "C"]);
  assert.deepEqual(sortStations(list, "name").map((s) => s.name), ["A", "B", "C"]);
  assert.deepEqual(
    sortStations(list, "distance", { userPos }).map((s) => s.name),
    ["A", "B", "C"]
  );
  assert.deepEqual(
    sortStations(list, "free", { userPos }).map((s) => s.name),
    ["A", "C", "B"]
  );
  assert.deepEqual(sortStations(null, "name"), []);
});

test("sortStations usa a posição na rota quando disponível", () => {
  const index = buildRouteIndex([
    [0, 0],
    [0, 0.03],
  ]);
  const list = [
    { name: "longe", lat: 0, lon: 0.03 },
    { name: "perto", lat: 0, lon: 0.01 },
  ];

  assert.deepEqual(
    sortStations(list, "distance", { routeIndex: index, routeMode: true }).map((s) => s.name),
    ["perto", "longe"]
  );
});

test("tripTotals soma energia, recarga e custos", () => {
  const totals = tripTotals({
    totalKm: 300,
    kwh: 60,
    autonomy: 300,
    pricePerKwh: 1.2,
    stopsResults: [
      { energyKwh: 30, free: false, chargeMin: 20 },
      { energyKwh: 20, free: true, chargeMin: 15 },
    ],
  });

  assert.equal(totals.energyKwh, 60);
  assert.equal(totals.energyCost, 72);
  assert.equal(totals.chargeCost, 36);
  assert.equal(totals.totalCost, 108);
  assert.equal(totals.chargeMin, 35);
  assert.equal(totals.chargeKwh, 50);
  assert.equal(totals.totalEnergyKwh, 110);
  assert.equal(tripTotals().energyKwh, 0);
});

test("energyForDistance e effectiveChargePower tratam valores inválidos", () => {
  assert.equal(energyForDistance(60, 300, 150), 30);
  assert.equal(energyForDistance(60, 0, 150), 0);
  assert.equal(energyForDistance(60, 300, 0), 0);
  assert.equal(energyForDistance(0, 300, 150), 0);

  assert.equal(effectiveChargePower(120, 80), 80);
  assert.equal(effectiveChargePower(50, 80), 50);
  assert.equal(effectiveChargePower(0, 80), 80);
  assert.equal(effectiveChargePower(120, 0), 120);
  assert.equal(effectiveChargePower(null, null), 0);
});

test("filterStations combina potência, conector, grátis e 24h", () => {
  const stations = [
    { power: 150, connectors: ["ccs"], fee: "Grátis", status: "24h" },
    { power: 150, connectors: ["ccs"], fee: "Grátis", status: "" },
    { power: 22, connectors: ["type2"], fee: "Grátis", status: "24h" },
    { power: 150, connectors: ["ccs"], fee: "Cobrança", status: "24h" },
  ];

  assert.equal(
    filterStations(stations, {
      minPower: 100,
      connector: "ccs",
      freeOnly: true,
      open24h: true,
    }).length,
    1
  );
});

test("chargingMinutes usa 22 kW quando a potência é desconhecida", () => {
  assert.equal(chargingMinutes(45, 0), chargingMinutes(45, 22));
  assert.equal(chargingMinutes(45, null), chargingMinutes(45, 22));
});

test("formatEta mostra a data ao virar o dia", () => {
  const now = new Date(2026, 0, 1, 23, 59, 0).getTime();
  const out = formatEta(120, now);
  assert.ok(out.includes("/"), out);
});

test("buildShareUrl preserva parâmetros existentes", () => {
  const url = buildShareUrl(
    { lat: 1, lng: 2, label: "X" },
    "https://a.example/app/?foo=1&action=route"
  );
  const parsed = new URL(url);
  assert.equal(parsed.searchParams.get("foo"), "1");
  assert.equal(parsed.searchParams.get("action"), "route");
  assert.equal(parsed.searchParams.get("lat"), "1");
  assert.equal(parsed.searchParams.get("label"), "X");
});

test("parseShareParams decodifica e apara o rótulo", () => {
  const dest = parseShareParams("?lat=-1.5&lng=-2.5&label=%20S%C3%A3o%20Paulo%20");
  assert.deepEqual(dest, { lat: -1.5, lng: -2.5, label: "São Paulo" });
});

test("distanceKm é zero no mesmo ponto e simétrica", () => {
  assert.equal(distanceKm(0, 0, 0, 0), 0);
  const a = distanceKm(-23.5, -46.6, -22.9, -43.2);
  const b = distanceKm(-22.9, -43.2, -23.5, -46.6);
  assert.ok(Math.abs(a - b) < 1e-9);
});

test("stationPopupHtml inclui link do OSM e escapa o nome", () => {
  const html = stationPopupHtml({
    id: "node/1",
    name: "Posto <X>",
    lat: -23.5,
    lon: -46.6,
    connectors: ["ccs"],
    power: 50,
    operator: "",
    hours: "",
    fee: "Grátis",
  });

  assert.ok(html.includes("openstreetmap.org"));
  assert.ok(html.includes("Posto &lt;X&gt;"));
  assert.ok(html.includes("data-copy-text"));
});

test("storageUsageBytes soma apenas as chaves do app", () => {
  localStorage.setItem("evrc.prefs", JSON.stringify({ carId: "x" }));
  const used = storageUsageBytes();
  assert.ok(used > 0);

  localStorage.setItem("outra.chave", "x".repeat(1000));
  assert.equal(storageUsageBytes(), used);
});

test("formatBytes formata B, KB e MB", () => {
  assert.equal(formatBytes(512), "512 B");
  assert.equal(formatBytes(2048), "2.0 KB");
  assert.equal(formatBytes(2 * 1024 * 1024), "2.0 MB");
  assert.equal(formatBytes(-10), "0 B");
});

test("clamp limita valores e trata inválidos", () => {
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(-1, 0, 10), 0);
  assert.equal(clamp(99, 0, 10), 10);
  assert.equal(clamp("7", 0, 10), 7);
  assert.equal(clamp(NaN, 3, 10), 3);
  assert.equal(clamp(NaN, NaN, NaN), 0);
});

test("toFiniteNumber usa fallback para valores inválidos", () => {
  assert.equal(toFiniteNumber("12.5"), 12.5);
  assert.equal(toFiniteNumber("abc", 9), 9);
  assert.equal(toFiniteNumber(Infinity, 4), 4);
  assert.equal(toFiniteNumber(null, 2), 2);
});

test("isValidLatLng valida faixas e tipos", () => {
  assert.equal(isValidLatLng(0, 0), true);
  assert.equal(isValidLatLng(-23.5, -46.6), true);
  assert.equal(isValidLatLng(90, 180), true);
  assert.equal(isValidLatLng(" -23.5 ", "-46.6"), true);
  assert.equal(isValidLatLng(91, 0), false);
  assert.equal(isValidLatLng(0, 181), false);
  assert.equal(isValidLatLng("x", 0), false);
  assert.equal(isValidLatLng("", 0), false);
  assert.equal(isValidLatLng("   ", 0), false);
  assert.equal(isValidLatLng(true, false), false);
  assert.equal(isValidLatLng([], []), false);
  assert.equal(isValidLatLng({}, {}), false);
});

test("formatDistance, formatDuration e formatEta tratam inválidos", () => {
  assert.equal(formatDistance(-1), "—");
  assert.equal(formatDistance(NaN), "—");
  assert.equal(formatDuration(-1), "—");
  assert.equal(formatDuration(Infinity), "—");
  assert.equal(formatEta(-1), "—");
  assert.equal(formatEta(NaN), "—");
});
