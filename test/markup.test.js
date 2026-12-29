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
  assert.ok(html.includes('href="./manifest.webmanifest"'));
  assert.ok(html.includes('src="./js/main.js"'));

  const list = ids(html);
  assert.equal(new Set(list).size, list.length);
});

test("HTML não contém texto duplamente codificado", () => {
  assert.equal(/[ÃÂâ][^\sA-Za-z0-9]/.test(html), false);
});

test("todas as referências getElementById do main existem no HTML", () => {
  const htmlIds = new Set(ids(html));
  const refs = [...main.matchAll(/getElementById\("([^"]+)"\)/g)].map((m) => m[1]);
  const missing = [...new Set(refs)].filter((id) => !htmlIds.has(id));
  assert.deepEqual(missing, []);

  const declaredEls = new Set(
    [...main.matchAll(/^\s{2}([A-Za-z0-9_]+): document\.getElementById/gm)].map((m) => m[1])
  );
  const usedEls = [...new Set([...main.matchAll(/\bels\.([A-Za-z0-9_]+)/g)].map((m) => m[1]))];
  assert.deepEqual(usedEls.filter((key) => !declaredEls.has(key)), []);
});

test("manifest é JSON válido com atalhos esperados", () => {
  const manifest = JSON.parse(
    readFileSync(new URL("../public/manifest.webmanifest", import.meta.url), "utf8")
  );
  assert.equal(manifest.name, "EV Route Charger");
  assert.equal(manifest.prefer_related_applications, false);
  assert.equal(manifest.launch_handler.client_mode, "navigate-existing");
  assert.equal(manifest.start_url, "./");
  assert.equal(manifest.icons[0].src, "./icons/icon.svg");
  const actions = manifest.shortcuts.map((s) => new URL(s.url, "https://x/").searchParams.get("action"));
  assert.deepEqual(actions.sort(), ["alerts", "favorites", "history", "route"]);
});

test("service worker só ativa nova versão após mensagem", () => {
  assert.ok(sw.includes("SKIP_WAITING"));
  assert.ok(sw.includes('addEventListener("message"'));
  const installBlock = sw.match(/addEventListener\("install"[\s\S]*?\n\}\);/)[0];
  assert.equal(installBlock.includes("skipWaiting"), false);
  assert.ok(sw.includes('"evrc-v6"'));
  assert.ok(sw.includes('appUrl("offline.html")'));
  assert.ok(main.includes('register("./sw.js")'));
});

test("página offline tem conteúdo mínimo e link de retorno", () => {
  assert.ok(offline.includes('<html lang="pt-BR">'));
  assert.ok(offline.includes("Você está offline"));
  assert.ok(offline.includes('href="./"'));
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

test("classe .hidden esconde mesmo elementos com display próprio (ex.: aviso de nova versão)", () => {
  const css = readFileSync(new URL("../css/style.css", import.meta.url), "utf8");
  assert.match(css, /\.hidden\s*\{\s*display:\s*none\s*!important;?\s*\}/);
  assert.ok(html.includes('id="sw-update" class="update-banner hidden"'));
});
