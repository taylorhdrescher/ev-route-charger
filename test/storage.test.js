import test from "node:test";
import assert from "node:assert/strict";
import {
  storageAvailable,
  readJson,
  writeJson,
  removeKey,
  readText,
  writeText,
} from "../js/storage.js";

function memoryStorage() {
  const store = new Map();
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
    clear: () => store.clear(),
  };
}

function brokenStorage() {
  return {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("quota");
    },
    removeItem: () => {
      throw new Error("blocked");
    },
  };
}

test("storageAvailable detecta armazenamento funcional e bloqueado", () => {
  assert.equal(storageAvailable(memoryStorage()), true);
  assert.equal(storageAvailable(brokenStorage()), false);
  assert.equal(storageAvailable(null), false);
});

test("readJson/writeJson fazem ida e volta e usam fallback", () => {
  const storage = memoryStorage();
  assert.equal(readJson("k", { fallback: true }, storage).fallback, true);
  assert.equal(writeJson("k", { a: 1 }, storage), true);
  assert.deepEqual(readJson("k", null, storage), { a: 1 });

  storage.setItem("bad", "{not json");
  assert.equal(readJson("bad", "fallback", storage), "fallback");
});

test("writeJson/removeKey não lançam com armazenamento quebrado", () => {
  const storage = brokenStorage();
  assert.equal(writeJson("k", { a: 1 }, storage), false);
  assert.equal(removeKey("k", storage), false);
  assert.equal(readJson("k", null, storage), null);
});

test("writeJson rejeita valores nao serializaveis sem gravar lixo", () => {
  const storage = memoryStorage();
  assert.equal(writeJson("u", undefined, storage), false);
  assert.equal(readJson("u", "vazio", storage), "vazio");

  const circular = {};
  circular.self = circular;
  assert.equal(writeJson("c", circular, storage), false);
  assert.equal(readJson("c", "vazio", storage), "vazio");
});

test("readText/writeText tratam texto puro e falhas", () => {
  const storage = memoryStorage();
  assert.equal(readText("t", "vazio", storage), "vazio");
  assert.equal(writeText("t", "abc", storage), true);
  assert.equal(readText("t", "", storage), "abc");
  assert.equal(writeText("t", 42, storage), true);
  assert.equal(readText("t", "", storage), "42");
  assert.equal(readText("t", "", brokenStorage()), "");
});
