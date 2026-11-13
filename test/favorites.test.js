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

import {
  getFavorites,
  addFavorite,
  removeFavorite,
  sanitizeFavorite,
  shortLabel,
  MAX_FAVORITES,
} from "../js/favorites.js";

beforeEach(() => {
  globalThis.localStorage.clear();
});

test("favoritos validam coordenadas e normalizam texto", () => {
  const result = addFavorite({
    label: "  Praia   Grande, Santos - SP  ",
    lat: "-24.0",
    lng: "-46.4",
  });

  assert.equal(result.error, null);
  assert.equal(result.duplicate, false);
  assert.equal(result.favorite.name, "Praia Grande");
  assert.equal(result.favorite.label, "Praia Grande, Santos - SP");
  assert.equal(result.favorite.lat, -24);
  assert.equal(getFavorites().length, 1);
});

test("favorito inválido não é salvo e duplicata reaproveita o existente", () => {
  const invalid = addFavorite({ label: "X", lat: 200, lng: 0 });
  assert.equal(invalid.error, "invalid");
  assert.equal(invalid.favorite, null);
  assert.equal(getFavorites().length, 0);

  const first = addFavorite({ label: "Casa", lat: -23.5, lng: -46.6 });
  const dupe = addFavorite({ label: "Casa 2", lat: -23.50001, lng: -46.60001 });
  assert.equal(dupe.duplicate, true);
  assert.equal(dupe.favorite.id, first.favorite.id);
  assert.equal(getFavorites().length, 1);
});

test("getFavorites ignora lixo, remove duplicatas e respeita o limite", () => {
  localStorage.setItem(
    "evrc.favorites",
    JSON.stringify([
      { id: "a", name: "A", label: "A", lat: 1, lng: 2, createdAt: 1 },
      { id: "a", name: "A2", label: "A2", lat: 3, lng: 4, createdAt: 2 },
      { id: "b", name: "B", label: "B", lat: 1.000001, lng: 2.000001, createdAt: 3 },
      { id: "c", name: "C", label: "C", lat: "x", lng: 2 },
      null,
      "nope",
    ])
  );

  const list = getFavorites();
  assert.equal(list.length, 1);
  assert.equal(list[0].id, "a");

  for (let i = 0; i < MAX_FAVORITES + 5; i += 1) {
    addFavorite({ label: `Fav ${i}`, lat: 10 + i, lng: 20 + i });
  }
  assert.equal(getFavorites().length, MAX_FAVORITES);
  assert.equal(addFavorite({ label: "Extra", lat: 80, lng: 80 }).error, "limit");
});

test("removeFavorite e sanitizeFavorite tratam ids e entrada inválida", () => {
  const created = addFavorite({ label: "Rio, RJ", lat: -22.9, lng: -43.2 });
  assert.equal(removeFavorite(created.favorite.id), true);
  assert.equal(getFavorites().length, 0);
  assert.equal(sanitizeFavorite(null), null);
  assert.equal(sanitizeFavorite({ lat: 1, lng: 2, label: "" }).label, "Destino");
  assert.equal(shortLabel("  A, B  "), "A");
});

test("addFavorite reporta falha de armazenamento sem quebrar", () => {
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
    const result = addFavorite({ label: "Sem espaço", lat: 1, lng: 2 });
    assert.equal(result.error, "storage");
    assert.ok(result.favorite);
  } finally {
    globalThis.localStorage = original;
  }
});
