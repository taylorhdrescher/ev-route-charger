import test from "node:test";
import assert from "node:assert/strict";
import { buildShareUrl, buildShareText, parseShareParams, cleanLabel } from "../js/share.js";
import { parseCoords } from "../js/coords.js";

test("buildShareUrl valida destino, base e rótulo", () => {
  assert.equal(buildShareUrl(null), "");
  assert.equal(buildShareUrl({ lat: 200, lng: 0, label: "X" }), "");
  assert.equal(buildShareUrl({ lat: 1, lng: 2, label: "  " }), "");
  assert.equal(buildShareUrl({ lat: 1, lng: 2, label: "X" }, "not a url"), "");

  const url = buildShareUrl(
    { lat: "-23.5", lng: "-46.6", label: "  São   Paulo, SP  " },
    "https://app.example/ev/"
  );
  const parsed = new URL(url);
  assert.equal(parsed.searchParams.get("lat"), "-23.5");
  assert.equal(parsed.searchParams.get("lng"), "-46.6");
  assert.equal(parsed.searchParams.get("label"), "São Paulo, SP");
});

test("buildShareUrl preserva parâmetros e trunca rótulos longos", () => {
  const label = "A".repeat(300);
  const url = buildShareUrl({ lat: 1, lng: 2, label }, "https://a.example/app/?foo=1");
  const parsed = new URL(url);
  assert.equal(parsed.searchParams.get("foo"), "1");
  assert.equal(parsed.searchParams.get("label").length, 160);
});

test("buildShareText usa fallback e limita partes", () => {
  assert.equal(buildShareText({}), "Rota até destino");
  assert.equal(buildShareText({ label: "  Rio  " }), "Rota até Rio");
  assert.equal(
    buildShareText({ label: "Rio", distanceText: " 400 km ", etaText: " 14:30 " }),
    "Rota até Rio · 400 km · chegada 14:30"
  );
  assert.ok(buildShareText({ distanceText: "x".repeat(100) }).length < 100);
});

test("parseShareParams rejeita links inválidos e normaliza rótulo", () => {
  assert.equal(parseShareParams(""), null);
  assert.equal(parseShareParams("?lat=1"), null);
  assert.equal(parseShareParams("?lat=&lng=&label=X"), null);
  assert.equal(parseShareParams("?lat=%20&lng=2&label=X"), null);
  assert.equal(parseShareParams("?lat=abc&lng=2&label=X"), null);
  assert.equal(parseShareParams("?lat=200&lng=2&label=X"), null);
  assert.equal(parseShareParams("?lat=1&lng=2&label=%20%20"), null);

  assert.deepEqual(parseShareParams("?lat=-1.5&lng=-2.5&label=%20S%C3%A3o%20Paulo%20"), {
    lat: -1.5,
    lng: -2.5,
    label: "São Paulo",
  });
});

test("cleanLabel apara, colapsa espaços e limita o tamanho", () => {
  assert.equal(cleanLabel("  A   B  "), "A B");
  assert.equal(cleanLabel("", "Destino"), "Destino");
  assert.equal(cleanLabel("x".repeat(300)).length, 160);
});

test("parseCoords aceita formatos comuns e decimais com vírgula", () => {
  assert.deepEqual(parseCoords("-23.55, -46.63"), { lat: -23.55, lng: -46.63 });
  assert.deepEqual(parseCoords("10;20"), { lat: 10, lng: 20 });
  assert.deepEqual(parseCoords("  1.5 2.5  "), { lat: 1.5, lng: 2.5 });
  assert.deepEqual(parseCoords("-23,55; -46,63"), { lat: -23.55, lng: -46.63 });
  assert.equal(parseCoords("10;20;30"), null);
  assert.equal(parseCoords("São Paulo"), null);
  assert.equal(parseCoords("91, 0"), null);
  assert.equal(parseCoords("0, 181"), null);
  assert.equal(parseCoords(""), null);
  assert.equal(parseCoords(null), null);
});
