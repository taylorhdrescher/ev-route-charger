import test, { afterEach } from "node:test";
import assert from "node:assert/strict";

import {
  findStationNear,
  fetchChargingStations,
  clearStationsCache,
  powerFromText,
  parsePower,
  normalizeStation,
  dedupeStations,
  stationSummary,
  stationScore,
  filterStations,
  searchStations,
  sortStations,
  stationPopupHtml,
  stationsCacheSize,
} from "../js/stations.js";

import { buildRouteIndex } from "../js/geo.js";

const realFetch = globalThis.fetch;
let calls = 0;

function node(id, lat, lon, tags) {
  return { type: "node", id, lat, lon, tags };
}

function mockOverpass(elements) {
  calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return { ok: true, status: 200, json: async () => ({ elements }) };
  };
}

afterEach(() => {
  globalThis.fetch = realFetch;
  clearStationsCache();
});

const nearType2 = node(1, 0, 0.001, {
  name: "Type2 Perto",
  "socket:type2": "yes",
  "charging:output": "22 kW",
});

const farCcs = node(2, 0, 0.01, {
  name: "CCS Longe",
  "socket:ccs": "yes",
  "charging:output": "22 kW",
});

test("sem filtros escolhe o posto mais próximo", async () => {
  mockOverpass([nearType2, farCcs]);

  const station = await findStationNear(0, 0, 8, {});
  assert.equal(station.name, "Type2 Perto");
  assert.equal(calls, 1);
});

test("filtro de conector escolhe o posto compatível mais distante", async () => {
  mockOverpass([nearType2, farCcs]);

  const station = await findStationNear(0, 0, 8, { connector: "ccs" });
  assert.equal(station.name, "CCS Longe");
});

test("filtro de potência sem posto compatível retorna null (com fallback)", async () => {
  mockOverpass([nearType2, farCcs]);

  const station = await findStationNear(0, 0, 8, { minPower: 50 });
  assert.equal(station, null);
  assert.equal(calls, 2);
});

test("cache reaproveita a área e força nova busca quando pedido", async () => {
  mockOverpass([nearType2]);
  const bbox = [-1, -1, 1, 1];

  const first = await fetchChargingStations(bbox);
  assert.equal(calls, 1);

  const second = await fetchChargingStations(bbox);
  assert.equal(calls, 1);
  assert.deepEqual(second, first);

  await fetchChargingStations(bbox, { force: true });
  assert.equal(calls, 2);
});

test("fetchChargingStations para de tentar quando o prazo total termina", async () => {
  const realNow = Date.now;
  const realWarn = console.warn;
  let attempts = 0;

  globalThis.fetch = async () => {
    attempts += 1;
    Date.now = () => realNow() + 60000;
    throw new Error("Overpass fora do ar");
  };
  console.warn = () => {};

  try {
    await assert.rejects(
      () => fetchChargingStations([-1, -1, 1, 1], { force: true }),
      /Overpass fora do ar/
    );
    assert.equal(attempts, 1);
  } finally {
    Date.now = realNow;
    console.warn = realWarn;
  }
});

test("powerFromText extrai kW de textos variados", () => {
  assert.equal(powerFromText("120 kW"), 120);
  assert.equal(powerFromText("22kw"), 22);
  assert.equal(powerFromText("7,4 kW"), 7.4);
  assert.equal(powerFromText("sem potência"), 0);
});

test("parsePower prioriza saídas de tomada e aceita capacity/nome", () => {
  assert.equal(
    parsePower({ "socket:type2:output": "22 kW", "socket:ccs:output": "150 kW" }),
    150
  );
  assert.equal(parsePower({ capacity: "120kw" }), 120);
  assert.equal(parsePower({ name: "Posto 50 kW" }), 50);
  assert.equal(parsePower({}), null);
});

test("normalizeStation valida coordenadas e normaliza campos", () => {
  const station = normalizeStation(
    node(9, -23.5, -46.6, {
      name: "Posto Central",
      operator: "Rede X",
      "socket:ccs": "yes",
      "charging:output": "150 kW",
      fee: "no",
      opening_hours: "24/7",
    })
  );

  assert.equal(station.id, "node/9");
  assert.equal(station.name, "Posto Central");
  assert.equal(station.power, 150);
  assert.deepEqual(station.connectors, ["ccs"]);
  assert.equal(station.fee, "Grátis");
  assert.equal(station.status, "24h");
  assert.equal(normalizeStation(node(10, 100, 0, {})), null);
  assert.equal(normalizeStation(node(11, null, 0, {})), null);
});

test("normalizeStation ignora tomadas marcadas como indisponiveis", () => {
  const station = normalizeStation(
    node(12, 0, 0, {
      name: "Posto Misto",
      "socket:ccs": "no",
      "socket:type2": "yes",
      "socket:chademo": "0",
    })
  );

  assert.deepEqual(station.connectors, ["type2"]);
});

test("dedupeStations remove ids repetidos e nomes iguais muito próximos", () => {
  const a = { id: "node/1", name: "Posto A", lat: 0, lon: 0 };
  const sameId = { id: "node/1", name: "Outro nome", lat: 0.2, lon: 0.2 };
  const sameNameNear = { id: "node/2", name: "Posto A", lat: 0.0001, lon: 0.0001 };
  const sameNameFar = { id: "node/3", name: "Posto A", lat: 0.1, lon: 0.1 };
  const invalid = { id: "node/4", name: "Inválido", lat: null, lon: 0 };

  const out = dedupeStations([a, sameId, sameNameNear, sameNameFar, invalid]);
  assert.deepEqual(out.map((s) => s.id), ["node/1", "node/3"]);
});

test("stationSummary conta rápidos, grátis, 24h e sem potência", () => {
  const summary = stationSummary([
    { power: 150, fee: "Grátis", status: "24h" },
    { power: 22, fee: "Cobrança", status: "" },
    { power: null, fee: "", status: "24h" },
  ]);

  assert.deepEqual(summary, { total: 3, fast: 1, free: 1, open24h: 2, unknownPower: 1 });
});

test("stationScore prefere posto rápido mesmo com pequeno desvio", () => {
  const slowNear = { lat: 0, lon: 0.001, power: 22 };
  const fastFar = { lat: 0, lon: 0.01, power: 150 };
  const userPos = { lat: 0, lng: 0 };

  assert.ok(stationScore(fastFar, { userPos }) < stationScore(slowNear, { userPos }));
  assert.equal(stationScore(null), Infinity);
  assert.equal(stationScore({ lat: 999, lon: 0, power: 50 }), Infinity);
});

test("filterStations aplica potência máxima e busca inclui tarifa/conectores", () => {
  const list = [
    { name: "Rápido", power: 150, connectors: ["ccs"], fee: "Cobrança", hours: "24/7" },
    { name: "Lento", power: 22, connectors: ["type2"], fee: "Grátis", hours: "" },
  ];

  assert.deepEqual(
    filterStations(list, { minPower: 50, maxPower: 200 }).map((s) => s.name),
    ["Rápido"]
  );
  assert.deepEqual(searchStations(list, "gratis").map((s) => s.name), ["Lento"]);
  assert.deepEqual(searchStations(list, "ccs").map((s) => s.name), ["Rápido"]);
  assert.deepEqual(searchStations(list, "24h").map((s) => s.name), ["Rápido"]);
});

test("cache controla tamanho e limpeza", async () => {
  mockOverpass([nearType2]);

  await fetchChargingStations([-1, -1, 1, 1]);
  await fetchChargingStations([-2, -2, 2, 2]);
  assert.equal(stationsCacheSize(), 2);

  clearStationsCache();
  assert.equal(stationsCacheSize(), 0);
});

test("fetchChargingStations rejeita bbox inválida antes de buscar", async () => {
  mockOverpass([nearType2]);

  await assert.rejects(() => fetchChargingStations(null), /Área de busca inválida/);
  await assert.rejects(() => fetchChargingStations([0, 0, 200, 1]), /Área de busca inválida/);
  await assert.rejects(() => fetchChargingStations([10, 0, -10, 1]), /Área de busca inválida/);
  assert.equal(calls, 0);
});

test("normalizeStation e parsePower toleram entradas ausentes", () => {
  assert.equal(normalizeStation(null), null);
  assert.equal(normalizeStation({ tags: {} }), null);
  assert.equal(parsePower(null), null);

  const station = normalizeStation({ id: 7, lat: 0, lon: 0 });
  assert.equal(station.id, "node/7");
  assert.equal(station.name, "Posto sem nome");
});

test("filtros e busca ignoram itens nulos", () => {
  const list = [null, { power: 22 }, { power: 150, name: "Rápido", connectors: ["ccs"] }];
  assert.equal(filterStations(list, { minPower: 50 }).length, 1);
  assert.equal(searchStations(list, "rapido").length, 1);
  assert.deepEqual(searchStations(null, "x"), []);
});

test("sortStations descarta inválidos e tolera posição do usuário inválida", () => {
  const list = [
    { name: "Inválido", lat: 999, lon: 0, power: 150 },
    { name: "A", lat: 0, lon: 0.01, power: 22 },
    { name: "B", lat: 0, lon: 0, power: 150 },
  ];

  assert.deepEqual(
    sortStations(list, "power", { userPos: { lat: "x", lng: 0 } }).map((s) => s.name),
    ["B", "A"]
  );
});

test("stationPopupHtml escapa conteúdo e trata posto inválido", () => {
  assert.equal(stationPopupHtml(null), "");
  assert.equal(stationPopupHtml({ lat: 999, lon: 0, name: "x" }), "");

  const html = stationPopupHtml({
    id: 'node/1" onclick="x',
    name: "<img src=x>",
    operator: "<b>Rede</b>",
    connectors: ["ccs", "<script>"],
    power: 150,
    lat: 0,
    lon: 0,
  });

  assert.ok(html.includes("&lt;img src=x&gt;"));
  assert.ok(html.includes("&lt;b&gt;Rede&lt;/b&gt;"));
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("150 kW"));
});

test("sortStations ordena por posicao na rota e potencia no empate", () => {
  const index = buildRouteIndex([
    [0, 0],
    [0, 0.03],
  ]);
  const list = [
    { name: "Longe", lat: 0, lon: 0.025, power: 22 },
    { name: "Perto lento", lat: 0, lon: 0.005, power: 50 },
    { name: "Perto rapido", lat: 0, lon: 0.005, power: 150 },
    { name: "Invalido", lat: 999, lon: 0, power: 300 },
  ];

  assert.deepEqual(
    sortStations(list, "distance", { routeIndex: index, routeMode: true }).map((s) => s.name),
    ["Perto rapido", "Perto lento", "Longe"]
  );
});

test("sortStations ordena por nome e tarifa", () => {
  const list = [
    { name: "Zulu", lat: 0, lon: 0.02, power: 22, fee: "Cobranca" },
    { name: "alfa", lat: 0, lon: 0.01, power: 150, fee: "Gr\u00e1tis" },
  ];
  assert.deepEqual(sortStations(list, "name").map((s) => s.name), ["alfa", "Zulu"]);
  assert.deepEqual(sortStations(list, "free").map((s) => s.name), ["alfa", "Zulu"]);
});
