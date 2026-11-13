import test from "node:test";
import assert from "node:assert/strict";

import { stopPopupHtml } from "../js/routeInfo.js";

test("stopPopupHtml ignora parada ausente", () => {
  assert.equal(stopPopupHtml(null), "");
  assert.equal(stopPopupHtml("x"), "");
});

test("stopPopupHtml mostra mensagem sem posto", () => {
  const html = stopPopupHtml({
    n: 1,
    atKm: 120.4,
    radiusKm: "8",
    filtersActive: true,
  });

  assert.ok(html.includes("Parada 1"));
  assert.ok(html.includes("km 120"));
  assert.ok(html.includes("filtros num raio de 8 km"));
});

test("stopPopupHtml escapa dados e tolera campos ausentes", () => {
  const html = stopPopupHtml({
    n: "<b>1</b>",
    atKm: 10,
    station: {
      name: "<img src=x>",
      power: "150",
      connectors: ["ccs", "<script>"],
      detourKm: null,
    },
    onRoute: false,
    chargeMin: "20",
    energyKwh: "10",
    free: true,
  });

  assert.ok(html.includes("&lt;b&gt;1&lt;/b&gt;"));
  assert.ok(html.includes("&lt;img src=x&gt;"));
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(html.includes("150 kW"));
  assert.ok(html.includes("Desvio aprox.:</strong> —"));
  assert.ok(html.includes("~20 min"));
  assert.ok(html.includes("Grátis"));
});

test("stopPopupHtml usa detour da parada como fallback", () => {
  const html = stopPopupHtml({
    n: 2,
    atKm: 5,
    station: { name: "Posto", detourKm: 1.234 },
    onRoute: false,
    chargeMin: 5,
  });

  assert.ok(html.includes("1.2 km"));
});

test("stopPopupHtml calcula custo com preço válido", () => {
  const html = stopPopupHtml({
    n: 1,
    atKm: 1,
    station: { name: "Posto", detourKm: 0 },
    onRoute: true,
    chargeMin: 10,
    energyKwh: 5,
    pricePerKwh: 2,
  });

  assert.ok(html.includes("na rota"));
  assert.ok(html.includes("R$"));
});
