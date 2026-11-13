import test from "node:test";
import assert from "node:assert/strict";

import { geocode } from "../js/geocode.js";

function response({ ok = true, status = 200, json = null } = {}) {
  return {
    ok,
    status,
    json: async () => json,
  };
}

test("geocode retorna null para consulta vazia sem chamar fetch", async () => {
  let calls = 0;
  const result = await geocode("   ", {
    fetchImpl: async () => {
      calls++;
      return response();
    },
  });
  assert.equal(result, null);
  assert.equal(calls, 0);
});

test("geocode aceita coordenadas sem chamar rede", async () => {
  let calls = 0;
  const result = await geocode("-23,55; -46,63", {
    fetchImpl: async () => {
      calls++;
      return response();
    },
  });
  assert.deepEqual(result, { lat: -23.55, lng: -46.63, label: "-23,55; -46,63" });
  assert.equal(calls, 0);
});

test("geocode consulta Nominatim e devolve o primeiro resultado", async () => {
  let requested = "";
  const result = await geocode("Avenida Paulista", {
    fetchImpl: async (url) => {
      requested = url;
      return response({
        json: [{ lat: "-23.561", lon: "-46.656", display_name: "Avenida Paulista, São Paulo" }],
      });
    },
  });

  assert.deepEqual(result, {
    lat: -23.561,
    lng: -46.656,
    label: "Avenida Paulista, São Paulo",
  });
  assert.ok(requested.includes("q=Avenida%20Paulista"));
  assert.ok(requested.includes("accept-language=pt-BR"));
});

test("geocode usa o texto original quando display_name falta", async () => {
  const result = await geocode("Destino", {
    fetchImpl: async () => response({ json: [{ lat: "1", lon: "2" }] }),
  });
  assert.deepEqual(result, { lat: 1, lng: 2, label: "Destino" });
});

test("geocode retorna null para resposta vazia, JSON inválido ou coordenadas inválidas", async () => {
  assert.equal(await geocode("x", { fetchImpl: async () => response({ json: [] }) }), null);
  assert.equal(await geocode("x", { fetchImpl: async () => response({ json: null }) }), null);
  assert.equal(
    await geocode("x", { fetchImpl: async () => response({ json: [{ lat: "200", lon: "0" }] }) }),
    null
  );
});

test("geocode propaga erro HTTP com status", async () => {
  await assert.rejects(
    geocode("x", { fetchImpl: async () => response({ ok: false, status: 429 }) }),
    /Geocoding HTTP 429/
  );
});

test("geocode exige implementação de fetch disponível", async () => {
  await assert.rejects(geocode("x", { fetchImpl: null }), /Geocoding indisponível/);
});

test("geocode aborta por timeout e limpa o timer", async () => {
  const fetchImpl = (url, { signal }) =>
    new Promise((resolve, reject) => {
      signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
    });

  await assert.rejects(geocode("x", { fetchImpl, timeoutMs: 10 }), /aborted/);
});
