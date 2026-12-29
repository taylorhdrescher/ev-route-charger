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

import { suggestPlaces, parseSuggestions, placeLabel } from "../js/geocode.js";

const photon = {
  features: [
    { geometry: { coordinates: [-46.6566, -23.5614] }, properties: { name: "Avenida Paulista", city: "São Paulo", state: "São Paulo", country: "Brasil" } },
    { geometry: { coordinates: [-46.6566, -23.5614] }, properties: { name: "Avenida Paulista", city: "São Paulo", state: "São Paulo", country: "Brasil" } },
    { geometry: { coordinates: [200, 10] }, properties: { name: "Inválido" } },
    { geometry: { coordinates: [-47.8, -21.1] }, properties: { name: "Córrego", osm_key: "waterway" } },
    { geometry: { coordinates: [-47.8, -21.17] }, properties: { city: "Ribeirão Preto", state: "São Paulo", country: "Brasil" } },
  ],
};

test("placeLabel separa título e detalhes sem repetir", () => {
  assert.deepEqual(placeLabel({ city: "Campinas", state: "São Paulo", country: "Brasil" }), {
    title: "Campinas",
    subtitle: "São Paulo · Brasil",
  });
  assert.equal(placeLabel({ street: "Rua A", housenumber: "10" }).title, "Rua A, 10");
});

test("parseSuggestions remove duplicados e coordenadas inválidas", () => {
  const list = parseSuggestions(photon);
  assert.deepEqual(list.map((s) => s.title), ["Avenida Paulista", "Ribeirão Preto"]);
  assert.equal(list[0].lat, -23.5614);
  assert.equal(list[0].label, "Avenida Paulista, São Paulo, Brasil");
  assert.deepEqual(parseSuggestions(null), []);
});

test("suggestPlaces só busca com 3+ letras e usa o centro do mapa", async () => {
  let url = "";
  const fetchImpl = async (u) => {
    url = u;
    return { ok: true, status: 200, json: async () => photon };
  };
  assert.deepEqual(await suggestPlaces("Av", { fetchImpl }), []);
  assert.equal(url, "");
  const list = await suggestPlaces("Paulista", { fetchImpl, near: { lat: -23.5, lng: -46.6 } });
  assert.equal(list.length, 2);
  assert.ok(url.startsWith("https://photon.komoot.io/api/?"));
  assert.ok(url.includes("q=Paulista") && url.includes("lat=-23.5000") && url.includes("lon=-46.6000") && url.includes("zoom=8"));
});

test("suggestPlaces aceita coordenadas sem rede e falha com HTTP de erro", async () => {
  const coords = await suggestPlaces("-23.5, -46.6", { fetchImpl: () => assert.fail("sem rede") });
  assert.equal(coords[0].subtitle, "Coordenadas");
  await assert.rejects(suggestPlaces("Santos", { fetchImpl: async () => ({ ok: false, status: 429 }) }), /429/);
});
