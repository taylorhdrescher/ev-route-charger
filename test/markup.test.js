import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const main = readFileSync(new URL("../js/main.js", import.meta.url), "utf8");
const sw = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
const offline = readFileSync(new URL("../public/offline.html", import.meta.url), "utf8");

function ids(source) {
  return [...source.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
}

test("HTML tem skip link, main focável e IDs únicos", () => {
  assert.ok(html.includes('class="skip-link" href="#main-content"'));
  assert.ok(html.includes('id="main-content"'));
  assert.ok(html.includes('id="route-status"'));
  assert.ok(html.includes('tabindex="-1"'));
  assert.ok(html.includes('id="toast"'));
  assert.ok(html.includes('aria-atomic="true"'));

  const list = ids(html);
  assert.equal(new Set(list).size, list.length);
});

test("todas as referências getElementById do main existem no HTML", () => {
  const htmlIds = new Set(ids(html));
  const refs = [...main.matchAll(/getElementById\("([^"]+)"\)/g)].map((m) => m[1]);
  const missing = [...new Set(refs)].filter((id) => !htmlIds.has(id));
  assert.deepEqual(missing, []);
});

test("manifest é JSON válido com atalhos esperados", () => {
  const manifest = JSON.parse(
    readFileSync(new URL("../public/manifest.webmanifest", import.meta.url), "utf8")
  );
  assert.equal(manifest.name, "EV Route Charger");
  assert.equal(manifest.prefer_related_applications, false);
  assert.equal(manifest.launch_handler.client_mode, "navigate-existing");
  const actions = manifest.shortcuts.map((s) => new URL(s.url, "https://x/").searchParams.get("action"));
  assert.deepEqual(actions.sort(), ["alerts", "favorites", "history", "route"]);
});

test("service worker só ativa nova versão após mensagem", () => {
  assert.ok(sw.includes("SKIP_WAITING"));
  assert.ok(sw.includes('addEventListener("message"'));
  const installBlock = sw.match(/addEventListener\("install"[\s\S]*?\n\}\);/)[0];
  assert.equal(installBlock.includes("skipWaiting"), false);
  assert.ok(sw.includes('"evrc-v5"'));
  assert.ok(sw.includes('"/offline.html"'));
});

test("página offline tem conteúdo mínimo e link de retorno", () => {
  assert.ok(offline.includes('<html lang="pt-BR">'));
  assert.ok(offline.includes("Você está offline"));
  assert.ok(offline.includes('href="/"'));
  assert.ok(offline.includes("viewport"));
});

test("todos os campos de formulário têm rótulo acessível", () => {
  const fields = [...html.matchAll(/<(input|select|textarea)\b[^>]*\bid="([^"]+)"[^>]*>/g)];
  const missing = [];

  for (const [tag, , id] of fields) {
    const hasFor = new RegExp(`<label[^>]*\\bfor="${id}"`).test(html);
    const hasAria = /\baria-label(?:ledby)?="[^"]+"/.test(tag);
    if (!hasFor && !hasAria) missing.push(id);
  }

  assert.deepEqual(missing, []);
});

test("status dinâmicos usam regiões vivas e botões têm tipo", () => {
  for (const id of ["car-info", "stations-status", "route-status", "alerts-status", "data-status"]) {
    const tag = html.match(new RegExp(`<[^>]+id="${id}"[^>]*>`))[0];
    assert.ok(tag.includes('aria-live="polite"'), `${id} sem aria-live`);
  }

  const buttons = [...html.matchAll(/<button\b[^>]*>/g)].map((m) => m[0]);
  const missingType = buttons.filter((tag) => !/\btype="(button|submit|reset)"/.test(tag));
  assert.deepEqual(missingType, []);
});
