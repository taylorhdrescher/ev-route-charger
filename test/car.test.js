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

import { getChargePrefs, getPrefs, savePrefs, getCar, getUsefulRange, getPlanningRange, getCars, sanitizePrefs, DEFAULT_PREFS } from "../js/car.js";

beforeEach(() => {
  globalThis.localStorage.clear();
});

test("getChargePrefs mantém valores válidos", () => {
  assert.deepEqual(getChargePrefs({ arrivePct: 10, departPct: 80 }), {
    arrivePct: 10,
    departPct: 80,
  });
});

test("getChargePrefs limita faixas e garante saída acima da chegada", () => {
  assert.deepEqual(getChargePrefs({ arrivePct: -10, departPct: 5 }), {
    arrivePct: 0,
    departPct: 5,
  });
  assert.deepEqual(getChargePrefs({ arrivePct: 60, departPct: 40 }), {
    arrivePct: 45,
    departPct: 50,
  });
  assert.deepEqual(getChargePrefs({ arrivePct: 10, departPct: 120 }), {
    arrivePct: 10,
    departPct: 100,
  });
});

test("getPrefs mescla padrões com valores salvos", () => {
  const defaults = getPrefs();
  assert.equal(defaults.carId, getCars()[0].id);
  assert.equal(defaults.stationSort, "distance");
  assert.equal(defaults.stationOnRoute, false);

  savePrefs({ carId: "model-3", battery: 55 });
  const merged = getPrefs();

  assert.equal(merged.carId, "model-3");
  assert.equal(merged.battery, 55);
  assert.equal(merged.pricePerKwh, defaults.pricePerKwh);
});

test("getCar resolve o personalizado e getUsefulRange usa a bateria atual", () => {
  const custom = getCar({ carId: "custom", customAutonomy: 400, customKwh: 60 });
  assert.equal(custom.autonomy, 400);
  assert.equal(custom.kwh, 60);

  const model3 = getCar({ carId: "model-3" });
  assert.equal(getUsefulRange({ carId: "model-3", battery: 50 }), Math.round(model3.autonomy / 2));
});

test("getChargePrefs lida com valores ausentes ou inválidos", () => {
  assert.deepEqual(getChargePrefs({}), { arrivePct: 0, departPct: 80 });
  assert.deepEqual(getChargePrefs({ arrivePct: "x", departPct: null }), {
    arrivePct: 0,
    departPct: 80,
  });
});

test("getUsefulRange usa autonomia personalizada e bateria", () => {
  assert.equal(
    getUsefulRange({ carId: "custom", customAutonomy: 500, customKwh: 70, battery: 40 }),
    200
  );
});

test("sanitizePrefs limita números, ids e enums", () => {
  const prefs = sanitizePrefs({
    carId: "inexistente",
    battery: 300,
    customAutonomy: 10,
    customKwh: 999,
    pricePerKwh: -5,
    maxChargeKw: 999,
    arrivePct: 60,
    departPct: 10,
    stationMinPower: 999,
    stationConnector: "xpto",
    stationSort: "aleatorio",
    alertRadiusKm: 99,
    simSpeed: 9,
  });

  assert.equal(prefs.carId, DEFAULT_PREFS.carId);
  assert.equal(prefs.battery, 100);
  assert.equal(prefs.customAutonomy, 50);
  assert.equal(prefs.customKwh, 200);
  assert.equal(prefs.pricePerKwh, 0);
  assert.equal(prefs.maxChargeKw, 350);
  assert.equal(prefs.arrivePct, 45);
  assert.equal(prefs.departPct, 50);
  assert.equal(prefs.stationMinPower, 350);
  assert.equal(prefs.stationConnector, "");
  assert.equal(prefs.stationSort, "distance");
  assert.equal(prefs.alertRadiusKm, 10);
  assert.equal(prefs.simSpeed, 4);
});

test("sanitizePrefs preserva valores válidos e converte booleanos", () => {
  const prefs = sanitizePrefs({
    carId: "model-3",
    battery: 55,
    arrivePct: 15,
    departPct: 90,
    stationSort: "free",
    voiceAlerts: 1,
    showRange: "yes",
  });

  assert.equal(prefs.carId, "model-3");
  assert.equal(prefs.battery, 55);
  assert.equal(prefs.arrivePct, 15);
  assert.equal(prefs.departPct, 90);
  assert.equal(prefs.stationSort, "free");
  assert.equal(prefs.voiceAlerts, true);
  assert.equal(prefs.showRange, true);
});

test("getPrefs ignora JSON inválido e completa padrões", () => {
  localStorage.setItem("evrc.prefs", "{invalido");
  assert.deepEqual(getPrefs(), DEFAULT_PREFS);

  localStorage.setItem("evrc.prefs", JSON.stringify({ battery: 10 }));
  const prefs = getPrefs();
  assert.equal(prefs.battery, 10);
  assert.equal(prefs.carId, DEFAULT_PREFS.carId);
});

test("getCar e getUsefulRange limitam valores personalizados", () => {
  const car = getCar({ carId: "custom", customAutonomy: 9999, customKwh: 1 });
  assert.equal(car.autonomy, 1200);
  assert.equal(car.kwh, 10);

  assert.equal(getUsefulRange({ carId: "model-3", battery: 500 }), getCar({ carId: "model-3" }).autonomy);
  assert.equal(getUsefulRange({ carId: "model-3" }), Math.round(getCar({ carId: "model-3" }).autonomy * 0.8));
});

test("sanitizePrefs descarta chaves desconhecidas e nao vaza o objeto interno", () => {
  const prefs = sanitizePrefs({ battery: 50, extra: "x", __proto__: { polluted: true } });
  assert.equal(prefs.battery, 50);
  assert.equal("extra" in prefs, false);
  assert.equal("polluted" in prefs, false);

  const cars = getCars();
  cars[0].autonomy = 1;
  assert.notEqual(getCars()[0].autonomy, 1);
});

test("getCar e getUsefulRange usam padroes sem prefs", () => {
  assert.equal(getCar().id, DEFAULT_PREFS.carId);
  assert.equal(getUsefulRange(), Math.round(getCar().autonomy * (DEFAULT_PREFS.battery / 100)));
});

test("getPlanningRange guarda a reserva de chegada", () => {
  const prefs = { carId: "custom", customAutonomy: 300, customKwh: 60, battery: 80, arrivePct: 10, departPct: 80 };
  assert.equal(getUsefulRange(prefs), 240);
  assert.equal(getPlanningRange(prefs), 210);
  assert.equal(getPlanningRange({ ...prefs, battery: 5 }), 0, "abaixo da reserva não sobra alcance");
});
