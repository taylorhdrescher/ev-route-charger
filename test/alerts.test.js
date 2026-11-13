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

import {
  ALERT_TYPES,
  ALERT_COLORS,
  ALERT_PRIORITY,
  addAlert,
  getActiveAlerts,
  removeAlert,
  nearestAlert,
  dedupeAlerts,
  filterAlerts,
  sortAlerts,
  sortAlertsByDistance,
  alertDistanceKm,
  alertStats,
  ageMinutes,
  minutesLeft,
  alertPopupHtml,
  muteAlerts,
  unmuteAlerts,
  alertsMuted,
  muteRemainingMinutes,
} from "../js/alerts.js";

beforeEach(() => {
  globalThis.localStorage.clear();
});

function alert(overrides = {}) {
  const now = Date.now();
  return {
    id: `a${Math.random().toString(36).slice(2)}`,
    type: "radar",
    lat: -23.55,
    lng: -46.63,
    createdAt: now,
    expiresAt: now + 60000,
    ...overrides,
  };
}

test("tipos de alerta incluem acidente, fiscalização e obras", () => {
  assert.equal(Object.keys(ALERT_TYPES).length, 8);
  assert.equal(ALERT_TYPES.acidente.label, "Acidente");
  assert.equal(ALERT_TYPES.fiscalizacao.code, "FI");
  assert.equal(ALERT_TYPES.obras.ttlMin, 480);
  assert.ok(ALERT_TYPES.policia.priority < ALERT_TYPES.buraco.priority);
  assert.equal(ALERT_COLORS.obras, ALERT_TYPES.obras.color);
  assert.equal(ALERT_PRIORITY.buraco, ALERT_TYPES.buraco.priority);
});

test("addAlert valida tipo e coordenadas", () => {
  assert.equal(addAlert({ type: "inexistente", lat: 0, lng: 0 }), null);
  assert.equal(addAlert({ type: "radar", lat: null, lng: 0 }), null);
  assert.equal(addAlert({ type: "radar", lat: 0, lng: 181 }), null);

  const created = addAlert({ type: "acidente", lat: -23.5, lng: -46.6 });
  assert.equal(created.type, "acidente");
  assert.equal(getActiveAlerts().length, 1);
});

test("dedupeAlerts remove repetidos do mesmo tipo e mantém tipos distintos", () => {
  const a = alert({ id: "a", type: "radar", lat: 0, lng: 0 });
  const sameTypeNear = alert({ id: "b", type: "radar", lat: 0.0001, lng: 0.0001 });
  const otherTypeNear = alert({ id: "c", type: "policia", lat: 0.0001, lng: 0.0001 });
  const sameTypeFar = alert({ id: "d", type: "radar", lat: 0.1, lng: 0.1 });
  const invalid = alert({ id: "e", type: "radar", lat: null, lng: 0 });

  assert.deepEqual(
    dedupeAlerts([a, sameTypeNear, otherTypeNear, sameTypeFar, invalid]).map((x) => x.id),
    ["a", "c", "d"]
  );
});

test("sortAlerts ordena por prioridade e recência", () => {
  const older = alert({ id: "old", type: "buraco", createdAt: 1000 });
  const newer = alert({ id: "new", type: "buraco", createdAt: 2000 });
  const urgent = alert({ id: "urgent", type: "policia", createdAt: 500 });

  assert.deepEqual(
    sortAlerts([older, newer, urgent]).map((x) => x.id),
    ["urgent", "new", "old"]
  );
  assert.deepEqual(
    sortAlerts([older, newer, urgent], "recent").map((x) => x.id),
    ["new", "old", "urgent"]
  );
});

test("filterAlerts e alertStats resumem por tipo e expiração", () => {
  const now = Date.now();
  const list = [
    alert({ id: "1", type: "radar", expiresAt: now + 10 * 60000 }),
    alert({ id: "2", type: "radar", expiresAt: now + 60 * 60000 }),
    alert({ id: "3", type: "obras", expiresAt: now + 60 * 60000 }),
  ];

  assert.equal(filterAlerts(list, "radar").length, 2);
  assert.equal(filterAlerts(list, "").length, 3);

  const stats = alertStats(list);
  assert.equal(stats.total, 3);
  assert.deepEqual(stats.byType, { radar: 2, obras: 1 });
  assert.equal(stats.expiringSoon, 1);

  const expired = alert({ id: "exp", type: "radar", expiresAt: now - 1000 });
  assert.equal(alertStats([expired]).expiringSoon, 0);
});

test("alertas podem ser filtrados por raio e ordenados por distância", () => {
  const near = alert({ id: "near", type: "radar", lat: 0, lng: 0.01, createdAt: 1 });
  const far = alert({ id: "far", type: "radar", lat: 0, lng: 0.2, createdAt: 2 });
  const other = alert({ id: "other", type: "policia", lat: 0, lng: 0.005, createdAt: 3 });
  const list = [far, other, near];

  const within = filterAlerts(list, "", { origin: { lat: 0, lng: 0 }, maxKm: 2 });
  assert.deepEqual(within.map((a) => a.id), ["other", "near"]);
  assert.equal(filterAlerts(list, "", { origin: null, maxKm: 2 }).length, 3);

  assert.deepEqual(
    sortAlertsByDistance(list, { lat: 0, lng: 0 }).map((a) => a.id),
    ["other", "near", "far"]
  );
  assert.deepEqual(sortAlertsByDistance(list, null).map((a) => a.id), ["far", "other", "near"]);

  assert.equal(alertDistanceKm(null, 0, near), Infinity);
  assert.equal(alertDistanceKm(0, 0, null), Infinity);
  assert.ok(alertDistanceKm(0, 0, near) < 2);
});

test("getActiveAlerts descarta expirados, inválidos e duplicados", () => {
  const now = Date.now();
  globalThis.localStorage.setItem(
    "evrc.alerts",
    JSON.stringify([
      alert({ id: "ok", type: "radar", lat: 0, lng: 0, expiresAt: now + 60000 }),
      alert({ id: "expired", type: "radar", lat: 0.5, lng: 0.5, expiresAt: now - 1 }),
      alert({ id: "badType", type: "nada", lat: 0.2, lng: 0.2 }),
      alert({ id: "dup", type: "radar", lat: 0.0001, lng: 0.0001, expiresAt: now + 60000 }),
    ])
  );

  assert.deepEqual(getActiveAlerts().map((a) => a.id), ["ok"]);
});

test("nearestAlert respeita raio e coordenadas inválidas", () => {
  addAlert({ type: "radar", lat: 0, lng: 0.0135 });
  assert.equal(nearestAlert(0, 0, 1), null);
  assert.ok(nearestAlert(0, 0, 2));
  assert.equal(nearestAlert(null, 0, 2), null);
});

test("removeAlert e idade/tempo restante lidam com dados ausentes", () => {
  const created = addAlert({ type: "obras", lat: 1, lng: 1 });
  assert.equal(ageMinutes(created), 0);
  assert.ok(minutesLeft(created) > 400);

  removeAlert(created.id);
  assert.equal(getActiveAlerts().length, 0);
  assert.equal(ageMinutes(null), 0);
  assert.equal(minutesLeft(null), 0);
});

test("alertPopupHtml inclui código e remove tipos inválidos", () => {
  const html = alertPopupHtml(alert({ id: "x", type: "fiscalizacao" }));
  assert.ok(html.includes("FI"));
  assert.ok(html.includes("Fiscalização"));
  assert.ok(html.includes('data-id="x"'));
  assert.equal(alertPopupHtml({ type: "nada" }), "");
  assert.equal(alertPopupHtml(null), "");
});

test("estatísticas e ordenação ignoram itens nulos", () => {
  const list = [null, { type: "nada" }, alert({ id: "ok", type: "radar" })];
  const stats = alertStats(list);

  assert.deepEqual(stats.byType, { radar: 1 });
  assert.equal(stats.total, 3);
  assert.deepEqual(sortAlerts(list).map((a) => a.id), ["ok"]);
});

test("silenciar alertas bloqueia avisos e pode ser reativado", () => {
  addAlert({ type: "radar", lat: 0, lng: 0.0135 });
  assert.ok(nearestAlert(0, 0, 2));

  const until = muteAlerts(15);
  assert.ok(until > Date.now());
  assert.equal(alertsMuted(), true);
  assert.equal(muteRemainingMinutes(), 15);
  assert.equal(nearestAlert(0, 0, 2), null);

  unmuteAlerts();
  assert.equal(alertsMuted(), false);
  assert.equal(muteRemainingMinutes(), 0);
  assert.ok(nearestAlert(0, 0, 2));
});

test("silenciamento limita minutos e expira sozinho", () => {
  muteAlerts(0);
  assert.equal(muteRemainingMinutes(), 1);

  muteAlerts(999);
  assert.equal(muteRemainingMinutes(), 120);

  localStorage.setItem("evrc.alertMute", JSON.stringify({ until: Date.now() - 1 }));
  assert.equal(alertsMuted(), false);
  assert.equal(muteRemainingMinutes(), 0);
});
