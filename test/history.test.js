import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";

function memoryStorage() {
  const store = new Map();
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
    clear: () => store.clear(),
  };
}

globalThis.localStorage = memoryStorage();

import { getTrips, addTrip, clearTrips, sanitizeTrip, MAX_TRIPS } from "../js/history.js";

beforeEach(() => {
  globalThis.localStorage.clear();
});

test("addTrip normaliza texto, números e coordenadas", () => {
  const trip = addTrip({
    label: "  Viagem   longa  ",
    distanceKm: "-10",
    durationSec: "abc",
    energyKwh: 3.456,
    costBRL: -2,
    lat: "x",
    lng: 2,
  });

  assert.equal(trip.label, "Viagem longa");
  assert.equal(trip.distanceKm, 0);
  assert.equal(trip.durationSec, 0);
  assert.equal(trip.energyKwh, 3.456);
  assert.equal(trip.costBRL, 0);
  assert.equal(trip.lat, null);
  assert.equal(trip.lng, null);
  assert.ok(trip.endedAt > 0);
  assert.equal(trip.saved, true);
});

test("getTrips ignora lixo, deduplica ids e ordena por data", () => {
  localStorage.setItem(
    "evrc.trips",
    JSON.stringify([
      { id: "a", label: "Antiga", distanceKm: 10, endedAt: 1000 },
      { id: "b", label: "Nova", distanceKm: 20, endedAt: 2000 },
      { id: "a", label: "Repetida", distanceKm: 30, endedAt: 3000 },
      null,
      { id: "c", label: "  ", endedAt: 4000 },
    ])
  );

  const trips = getTrips();
  assert.equal(trips.length, 3);
  assert.equal(trips[0].label, "Destino");
  assert.equal(trips[1].label, "Nova");
  assert.equal(trips[2].label, "Antiga");
});

test("histórico limita a 10 viagens e clearTrips limpa", () => {
  for (let i = 0; i < MAX_TRIPS + 3; i += 1) {
    addTrip({ label: `Viagem ${i}`, distanceKm: i });
  }

  assert.equal(getTrips().length, MAX_TRIPS);
  assert.equal(clearTrips(), true);
  assert.deepEqual(getTrips(), []);
});

test("sanitizeTrip usa fallback de label e data quando ausente", () => {
  const trip = sanitizeTrip({ label: "", lat: 1, lng: 2 });
  assert.equal(trip.label, "Destino");
  assert.equal(trip.lat, 1);
  assert.equal(trip.lng, 2);
  assert.ok(trip.endedAt > 0);
  assert.equal(sanitizeTrip(null), null);
});

test("addTrip não quebra quando o armazenamento falha", () => {
  const original = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: () => null,
    setItem: () => {
      throw new Error("quota");
    },
    removeItem: () => {},
    clear: () => {},
  };

  try {
    const trip = addTrip({ label: "Sem espaço", distanceKm: 5 });
    assert.ok(trip);
    assert.equal(trip.label, "Sem espaço");
    assert.equal(trip.saved, false);
  } finally {
    globalThis.localStorage = original;
  }
});
