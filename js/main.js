import { initMap, setUserPosition, getUserPosition, getMap, fitBoundsToCoords, renderStations, renderStops, clearStops, renderAlerts, showRangeCircle, clearRangeCircle, showTempPoint, clearTempPoint } from "./map.js";
import { getCars, getPrefs, savePrefs, sanitizePrefs, getCar, getUsefulRange, getPlanningRange, getChargePrefs } from "./car.js";
import { fetchChargingStations, stationPopupHtml, filterStations, findStationNear, searchStations as searchStationsByText, clearStationsCache, sortStations, stationSummary } from "./stations.js";
import { formatDistance, formatDuration, formatEta, formatBRL, formatBytes, stopCostBRL, CHARGE, distanceKm, chargingEnergyKwh, chargingMinutes, estimateBatteryPct, energyForDistance, effectiveChargePower, debounce } from "./utils.js";
import { isTripActive, processPosition, stopTrip, buildRouteIndex, updateRouteIndex, resetDeviation, startTrip, startSimulation, pauseSimulation, resumeSimulation, isSimulationPaused } from "./trip.js";
import { simulationMultiplier } from "./tripMath.js";
import { viaPointsFromStops, reprojectStops, stationsNearRoute, nearestOnRoute } from "./geo.js";
import { getActiveAlerts, addAlert, removeAlert, alertPopupHtml, ALERT_TYPES, nearestAlert, isSpeechSupported, speakAlert, speakText, ageMinutes, minutesLeft, playBeep, filterAlerts, sortAlerts, sortAlertsByDistance, alertStats, muteAlerts, unmuteAlerts, muteRemainingMinutes } from "./alerts.js";
import { getFavorites, addFavorite, removeFavorite, shortLabel } from "./favorites.js";
import { saveLastDestination, getLastDestination, clearLastDestination, addRecentDestination, getRecentDestinations, clearRecentDestinations } from "./session.js";
import { exportData, importData, clearAllData, storageUsageBytes, summarizeBackup, describeBackup } from "./data.js";
import { removeKey } from "./storage.js";
import { normalizeTheme, readTheme, saveTheme, THEME_PREFS } from "./theme.js";
import { buildShareUrl, buildShareText, parseShareParams } from "./share.js";
import { getTrips, addTrip, clearTrips } from "./history.js";
import {
  pendingStops as plannedPendingStops,
  nextStop as nextPlannedStop,
  stopEtaSeconds,
  planStats,
  planWarnings,
  placeStopsWithStations,
} from "./plan.js";
import { averageSpeedKmh, activeElapsedSec } from "./tripMath.js";
import { initUi, reveal, showTab, setSheet, isMobileLayout } from "./ui.js";
import { batteryProfile } from "./journey.js";
import { drawBatteryChart } from "./batteryChart.js";
import { attachAutocomplete } from "./autocomplete.js";
import { suggestPlaces } from "./geocode.js";

initUi();

initMap("map");

const mapInstance = getMap();
mapInstance.on("click", (e) => {
  if (e.sourceTarget !== mapInstance) return;
  showTempPoint(e.latlng.lat, e.latlng.lng);
});

mapInstance.on("popupopen", (e) => {
  const popupEl = e.popup.getElement();
  if (!popupEl) return;

  const stationBtn = popupEl.querySelector("[data-station-id]");
  if (stationBtn) {
    stationBtn.addEventListener("click", () => {
      const st = stations.find((s) => s.id === stationBtn.getAttribute("data-station-id"));
      if (!st) return;
      els.routeDest.value = st.name;
      traceToDestination({ lat: st.lat, lng: st.lon, label: st.name });
      mapInstance.closePopup();
    });
  }

  const mapBtn = popupEl.querySelector("[data-map-lat]");
  if (mapBtn) {
    mapBtn.addEventListener("click", () => {
      const lat = Number(mapBtn.getAttribute("data-map-lat"));
      const lng = Number(mapBtn.getAttribute("data-map-lng"));
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      const label = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
      els.routeDest.value = label;
      traceToDestination({ lat, lng, label });
      clearTempPoint();
      mapInstance.closePopup();
    });
  }

  const copyBtn = popupEl.querySelector("[data-copy-lat]");
  if (copyBtn) {
    copyBtn.addEventListener("click", async () => {
      const text = copyBtn.getAttribute("data-copy-text") || "";
      const ok = await copyText(text);
      copyBtn.textContent = ok ? "Coordenadas copiadas!" : "Não foi possível copiar";
    });
  }
});

const els = {
  netStatus: document.getElementById("net-status"),
  btnLocate: document.getElementById("btn-locate"),
  locateStatus: document.getElementById("locate-status"),
  carSelect: document.getElementById("car-select"),
  customRow: document.getElementById("custom-autonomy-row"),
  customAutonomy: document.getElementById("custom-autonomy"),
  customKwh: document.getElementById("custom-kwh"),
  battery: document.getElementById("battery"),
  batteryValue: document.getElementById("battery-value"),
  arrivePct: document.getElementById("arrive-pct"),
  arriveValue: document.getElementById("arrive-value"),
  departPct: document.getElementById("depart-pct"),
  departValue: document.getElementById("depart-value"),
  pricePerKwh: document.getElementById("price-per-kwh"),
  maxChargeKw: document.getElementById("max-charge-kw"),
  carInfo: document.getElementById("car-info"),
  btnStations: document.getElementById("btn-stations"),
  btnRefreshStations: document.getElementById("btn-refresh-stations"),
  btnClearStationCache: document.getElementById("btn-clear-station-cache"),
  btnClearStationSearch: document.getElementById("btn-clear-station-search"),
  stationsStatus: document.getElementById("stations-status"),
  stationCount: document.getElementById("station-count"),
  stationList: document.getElementById("station-list"),
  stationPowerFilter: document.getElementById("station-power-filter"),
  stationConnectorFilter: document.getElementById("station-connector-filter"),
  stationSearch: document.getElementById("station-search"),
  stationSort: document.getElementById("station-sort"),
  stationOnroute: document.getElementById("station-onroute"),
  stationFree: document.getElementById("station-free"),
  station24h: document.getElementById("station-24h"),
  toggleRange: document.getElementById("toggle-range"),
  routeDest: document.getElementById("route-dest"),
  routeOrigin: document.getElementById("route-origin"),
  btnSwap: document.getElementById("btn-swap"),
  originSuggestions: document.getElementById("origin-suggestions"),
  destSuggestions: document.getElementById("dest-suggestions"),
  batteryChart: document.getElementById("battery-chart"),
  batteryChartNote: document.getElementById("battery-chart-note"),
  btnRoute: document.getElementById("btn-route"),
  btnClearRoute: document.getElementById("btn-clear-route"),
  routeStatus: document.getElementById("route-status"),
  btnSaveRoute: document.getElementById("btn-save-route"),
  favCount: document.getElementById("fav-count"),
  favList: document.getElementById("fav-list"),
  favStatus: document.getElementById("fav-status"),
  routeSummary: document.getElementById("route-summary"),
  sumDistance: document.getElementById("sum-distance"),
  sumDuration: document.getElementById("sum-duration"),
  sumTotalTime: document.getElementById("sum-total-time"),
  sumStops: document.getElementById("sum-stops"),
  sumLeg: document.getElementById("sum-leg"),
  sumConsumption: document.getElementById("sum-consumption"),
  sumEnergy: document.getElementById("sum-energy"),
  sumChargeEnergy: document.getElementById("sum-charge-energy"),
  sumDetour: document.getElementById("sum-detour"),
  sumArrival: document.getElementById("sum-arrival"),
  sumCost: document.getElementById("sum-cost"),
  sumTotalCost: document.getElementById("sum-total-cost"),
  sumEta: document.getElementById("sum-eta"),
  btnTrip: document.getElementById("btn-trip"),
  btnSimulate: document.getElementById("btn-simulate"),
  btnPauseSim: document.getElementById("btn-pause-sim"),
  simSpeed: document.getElementById("sim-speed"),
  followTrip: document.getElementById("follow-trip"),
  tripStatus: document.getElementById("trip-status"),
  tripBox: document.getElementById("trip-box"),
  progressFill: document.getElementById("progress-fill"),
  tripProgress: document.getElementById("trip-progress"),
  tripRemaining: document.getElementById("trip-remaining"),
  tripNextStop: document.getElementById("trip-next-stop"),
  tripNextEta: document.getElementById("trip-next-eta"),
  tripBattery: document.getElementById("trip-battery"),
  tripSpeed: document.getElementById("trip-speed"),
  tripConsumption: document.getElementById("trip-consumption"),
  tripChargeMin: document.getElementById("trip-charge-min"),
  tripChargeCost: document.getElementById("trip-charge-cost"),
  tripTotalCost: document.getElementById("trip-total-cost"),
  tripEta: document.getElementById("trip-eta"),
  stopsStatus: document.getElementById("stops-status"),
  stopCount: document.getElementById("stop-count"),
  stopsList: document.getElementById("stops-list"),
  alertPardal: document.getElementById("alert-pardal"),
  alertPolicia: document.getElementById("alert-policia"),
  alertAcidente: document.getElementById("alert-acidente"),
  alertRadar: document.getElementById("alert-radar"),
  alertFiscalizacao: document.getElementById("alert-fiscalizacao"),
  alertAlagamento: document.getElementById("alert-alagamento"),
  alertObras: document.getElementById("alert-obras"),
  alertBuraco: document.getElementById("alert-buraco"),
  btnClearAlerts: document.getElementById("btn-clear-alerts"),
  btnRefreshAlerts: document.getElementById("btn-refresh-alerts"),
  btnMuteAlerts: document.getElementById("btn-mute-alerts"),
  voiceAlerts: document.getElementById("voice-alerts"),
  beepAlerts: document.getElementById("beep-alerts"),
  btnTestVoice: document.getElementById("btn-test-voice"),
  alertTypeFilter: document.getElementById("alert-type-filter"),
  alertSort: document.getElementById("alert-sort"),
  alertRadius: document.getElementById("alert-radius"),
  alertRadiusValue: document.getElementById("alert-radius-value"),
  alertsStatus: document.getElementById("alerts-status"),
  alertsList: document.getElementById("alerts-list"),
  btnExport: document.getElementById("btn-export"),
  btnImport: document.getElementById("btn-import"),
  importFile: document.getElementById("import-file"),
  dataStatus: document.getElementById("data-status"),
  swUpdate: document.getElementById("sw-update"),
  btnReloadApp: document.getElementById("btn-reload-app"),
  btnTheme: document.getElementById("btn-theme"),
  toast: document.getElementById("toast"),
  shortcutsHelp: document.getElementById("shortcuts-help"),
  recentRoutes: document.getElementById("recent-routes"),
  btnShare: document.getElementById("btn-share"),
  btnCopySummary: document.getElementById("btn-copy-summary"),
  btnFitRoute: document.getElementById("btn-fit-route"),
  historyCount: document.getElementById("history-count"),
  historyStatus: document.getElementById("history-status"),
  tripHistory: document.getElementById("trip-history"),
  btnClearHistory: document.getElementById("btn-clear-history"),
  btnInstall: document.getElementById("btn-install"),
  btnReset: document.getElementById("btn-reset"),
};

let prefs = getPrefs();
let alertWatchTimer = null;
let lastVoice = { id: null, at: 0 };
let lastBeep = { id: null, at: 0 };

function makeActivatable(el, onActivate) {
  el.tabIndex = 0;
  el.setAttribute("role", "button");
  el.addEventListener("click", onActivate);
  el.addEventListener("keydown", (e) => {
    if (e.target !== el) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onActivate();
    }
  });
}

let themePref = "dark";
let toastTimer = null;
let pendingDestination = null;
// Origem escolhida nas sugestões (ou já localizada); vazio = GPS/centro do mapa.
let pendingOrigin = null;

function showToast(message, type = "info") {
  if (!els.toast) return;
  els.toast.textContent = message;
  els.toast.className = `toast ${type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.add("hidden"), 3200);
}

function focusStatus(el) {
  if (!el || typeof el.focus !== "function") return;
  try {
    el.focus({ preventScroll: true });
  } catch (err) {
    el.focus();
  }
}

function effectiveTheme(pref) {
  if (pref !== "auto") return pref;
  try {
    return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  } catch (err) {
    return "dark";
  }
}

function themeLabel(pref) {
  if (pref === "light") return "claro";
  if (pref === "auto") return "sistema";
  return "escuro";
}

function applyTheme(theme, { persist = true } = {}) {
  themePref = normalizeTheme(theme);
  const effective = effectiveTheme(themePref);
  const light = effective === "light";
  document.body.classList.toggle("light-theme", light);
  document.body.dataset.themePref = themePref;
  if (els.btnTheme) {
    els.btnTheme.textContent = `Tema: ${themeLabel(themePref)}`;
    els.btnTheme.setAttribute("aria-label", `Tema atual: ${themeLabel(themePref)}. Alternar tema.`);
    els.btnTheme.setAttribute("aria-pressed", themePref === "light" ? "true" : "false");
  }
  if (persist) saveTheme(themePref);
}

function initTheme() {
  applyTheme(readTheme(), { persist: false });

  if (els.btnTheme) {
    els.btnTheme.addEventListener("click", () => {
      const index = THEME_PREFS.indexOf(themePref);
      const next = THEME_PREFS[(index + 1) % THEME_PREFS.length];
      applyTheme(next);
      showToast(`Tema ${themeLabel(next)} ativado.`);
    });
  }

  try {
    const media = window.matchMedia("(prefers-color-scheme: light)");
    const onChange = () => {
      if (themePref === "auto") applyTheme("auto", { persist: false });
    };
    if (media.addEventListener) media.addEventListener("change", onChange);
    else if (media.addListener) media.addListener(onChange);
  } catch (err) {
    console.warn("Preferência de tema do sistema indisponível:", err);
  }
}

function setBusy(button, busy) {
  if (!button) return;
  button.setAttribute("aria-busy", busy ? "true" : "false");
  button.disabled = busy;
}

initTheme();

function renderCarPanel() {
  const car = getCar(prefs);
  const charge = getChargePrefs(prefs);
  els.battery.value = prefs.battery;
  els.batteryValue.textContent = `${prefs.battery}%`;
  els.arrivePct.value = charge.arrivePct;
  els.arriveValue.textContent = `${charge.arrivePct}%`;
  els.departPct.value = charge.departPct;
  els.departValue.textContent = `${charge.departPct}%`;
  els.carSelect.value = prefs.carId;
  els.customAutonomy.value = prefs.customAutonomy ?? 300;
  els.customKwh.value = prefs.customKwh ?? 50;
  els.pricePerKwh.value = prefs.pricePerKwh ?? 1.2;
  els.maxChargeKw.value = prefs.maxChargeKw ?? 0;
  els.voiceAlerts.checked = !!prefs.voiceAlerts;
  els.beepAlerts.checked = !!prefs.beepAlerts;
  els.followTrip.checked = !!prefs.followTrip;
  els.simSpeed.value = String(Number(prefs.simSpeed) || 1);
  els.alertRadius.value = String(Number(prefs.alertRadiusKm) || 2);
  els.alertRadiusValue.textContent = `${Number(prefs.alertRadiusKm) || 2} km`;
  els.customRow.classList.toggle("hidden", car.id !== "custom");
  els.carInfo.textContent = `Autonomia cheia: ${car.autonomy} km (${car.kwh} kWh) · Alcance com ${prefs.battery}%: ${getUsefulRange(prefs)} km · Recarga ${charge.arrivePct}% → ${charge.departPct}%`;
  els.toggleRange.checked = Boolean(prefs.showRange);
  updateRangeCircle();
}

function updateRangeCircle() {
  const pos = getUserPosition();
  if (prefs.showRange && pos) {
    showRangeCircle(pos.lat, pos.lng, getUsefulRange(prefs));
  } else {
    clearRangeCircle();
  }
}

function populateCarSelect() {
  for (const car of getCars()) {
    const opt = document.createElement("option");
    opt.value = car.id;
    opt.textContent = `${car.name} (${car.autonomy} km)`;
    els.carSelect.appendChild(opt);
  }
}

function persist() {
  prefs = sanitizePrefs(prefs);
  savePrefs(prefs);
  renderCarPanel();
  rebuildPlan();
}

els.carSelect.addEventListener("change", () => {
  prefs.carId = els.carSelect.value;
  persist();
});

els.customAutonomy.addEventListener("change", () => {
  prefs.customAutonomy = Number(els.customAutonomy.value) || 300;
  persist();
});

els.customKwh.addEventListener("change", () => {
  prefs.customKwh = Number(els.customKwh.value) || 50;
  persist();
});

els.battery.addEventListener("input", () => {
  prefs.battery = Number(els.battery.value);
  persist();
});

els.toggleRange.addEventListener("change", () => {
  prefs.showRange = els.toggleRange.checked;
  savePrefs(prefs);
  updateRangeCircle();
});

document.addEventListener("click", (e) => {
  const btn = e.target.closest(".battery-preset");
  if (!btn) return;
  prefs.battery = Number(btn.dataset.battery);
  els.battery.value = prefs.battery;
  persist();
});

els.alertRadius.addEventListener("input", () => {
  const km = Math.min(10, Math.max(1, Number(els.alertRadius.value) || 2));
  prefs.alertRadiusKm = km;
  els.alertRadiusValue.textContent = `${km} km`;
  savePrefs(prefs);
  checkNearbyAlerts();
});

els.alertTypeFilter.addEventListener("change", refreshAlerts);
if (els.alertSort) els.alertSort.addEventListener("change", refreshAlerts);

function applyChargePrefs() {
  const charge = getChargePrefs(prefs);
  prefs.arrivePct = charge.arrivePct;
  prefs.departPct = charge.departPct;
  persist();
}

els.arrivePct.addEventListener("input", () => {
  prefs.arrivePct = Number(els.arrivePct.value) || 0;
  applyChargePrefs();
});

els.departPct.addEventListener("input", () => {
  prefs.departPct = Number(els.departPct.value) || 0;
  applyChargePrefs();
});

els.pricePerKwh.addEventListener("input", () => {
  prefs.pricePerKwh = Math.min(10, Math.max(0, Number(els.pricePerKwh.value) || 0));
  savePrefs(prefs);
  refreshCostUi();
});

els.maxChargeKw.addEventListener("input", () => {
  prefs.maxChargeKw = Math.min(350, Math.max(0, Number(els.maxChargeKw.value) || 0));
  savePrefs(prefs);
  if (currentRoute) rebuildPlan();
});

els.voiceAlerts.addEventListener("change", () => {
  if (els.voiceAlerts.checked && !isSpeechSupported()) {
    els.voiceAlerts.checked = false;
    prefs.voiceAlerts = false;
    savePrefs(prefs);
    els.alertsStatus.textContent = "Este navegador não suporta avisos por voz.";
    return;
  }

  prefs.voiceAlerts = els.voiceAlerts.checked;
  savePrefs(prefs);
  els.alertsStatus.textContent = prefs.voiceAlerts
    ? "Avisos por voz ativados."
    : "Avisos por voz desativados.";
});

els.beepAlerts.addEventListener("change", () => {
  prefs.beepAlerts = els.beepAlerts.checked;
  savePrefs(prefs);
  els.alertsStatus.textContent = prefs.beepAlerts
    ? "Bipe de aproximação ativado."
    : "Bipe de aproximação desativado.";
});

els.btnTestVoice.addEventListener("click", () => {
  if (!isSpeechSupported()) {
    els.alertsStatus.textContent = "Este navegador não suporta avisos por voz.";
    return;
  }
  speakText("Aviso de voz do EV Route Charger funcionando.");
  els.alertsStatus.textContent = "Testando aviso por voz...";
});

els.simSpeed.addEventListener("change", () => {
  prefs.simSpeed = Math.min(4, Math.max(1, Number(els.simSpeed.value) || 1));
  savePrefs(prefs);
});

els.followTrip.addEventListener("change", () => {
  prefs.followTrip = els.followTrip.checked;
  savePrefs(prefs);
});

els.btnLocate.addEventListener("click", () => {
  if (!navigator.geolocation) {
    els.locateStatus.textContent = "Geolocalização não suportada neste navegador.";
    return;
  }
  els.locateStatus.textContent = "Buscando sua posição...";

  navigator.geolocation.getCurrentPosition(
    (pos) => {
      setUserPosition(pos.coords.latitude, pos.coords.longitude);
      updateRangeCircle();
      els.locateStatus.textContent = "Posição atualizada no mapa.";
    },
    (err) => {
      if (err.code === 1) {
        els.locateStatus.textContent = "Permissão negada. Ative a localização nas configurações do navegador.";
      } else if (err.code === 3) {
        els.locateStatus.textContent = "Tempo esgotado ao buscar posição. Tente novamente.";
      } else {
        els.locateStatus.textContent = `Não foi possível obter a posição (${err.code}).`;
      }
    },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
  );
});

let stations = [];
let stationsUpdatedAt = 0;
let stationsToken = 0;
let stationsBusy = false;
let stationFilters = {
  minPower: Number(prefs.stationMinPower) || 0,
  connector: prefs.stationConnector || "",
  freeOnly: Boolean(prefs.stationFreeOnly),
  open24h: Boolean(prefs.station24h),
};
let routeMod = null;

async function getRouteMod() {
  if (!routeMod) routeMod = await import("./route.js");
  return routeMod;
}

function renderStationList(list = stations, sortMode = "distance", routeIndex = null, sortByRoute = false) {
  const userPos = getUserPosition();
  const sorted = sortStations(list, sortMode, {
    userPos,
    routeIndex,
    routeMode: sortByRoute,
  });

  els.stationCount.textContent = String(list.length);
  els.stationList.innerHTML = "";
  const fragment = document.createDocumentFragment();

  if (!sorted.length) {
    const empty = document.createElement("li");
    empty.className = "empty-state";
    empty.textContent = "Nenhum posto encontrado com estes filtros.";
    fragment.appendChild(empty);
    els.stationList.appendChild(fragment);
    return;
  }

  for (const st of sorted) {
    const li = document.createElement("li");
    li.className = "station-item";

    const title = document.createElement("span");
    title.className = "station-name";
    title.textContent = st.name;

    const meta = document.createElement("span");
    meta.className = "station-meta";
    const bits = [];
    if (st.power) bits.push(`${st.power} kW`);
    if (st.connectors.length) bits.push(st.connectors.join(" · "));
    if (st.status) bits.push(st.status);
    if (st.fee) bits.push(st.fee);
    if (routeIndex) {
      const near = nearestOnRoute(routeIndex, st.lat, st.lon);
      bits.push(`km ${Math.round(near.traveledKm)} da rota`);
      if (near.offRouteKm > 0.05) bits.push(`desvio ${near.offRouteKm.toFixed(1)} km`);
    }
    meta.textContent = bits.join(" | ") || "sem detalhes";

    li.append(title, meta);

    if (userPos) {
      const dist = document.createElement("span");
      dist.className = "station-distance";
      dist.textContent = `${distanceKm(userPos.lat, userPos.lng, st.lat, st.lon).toFixed(1)} km`;
      li.append(dist);
    }

    makeActivatable(li, () => {
      const map = getMap();
      map.setView([st.lat, st.lon], Math.max(map.getZoom(), 16));
      map.eachLayer((layer) => {
        if (layer.getLatLng && layer.getLatLng().lat === st.lat && layer.getLatLng().lng === st.lon) {
          layer.openPopup();
        }
      });
    });

    fragment.appendChild(li);
  }

  els.stationList.appendChild(fragment);
}

async function searchStations(force = false) {
  const token = ++stationsToken;
  const map = getMap();
  const bounds = map.getBounds();
  const bbox = [bounds.getSouth(), bounds.getWest(), bounds.getNorth(), bounds.getEast()];

  stationsBusy = true;
  els.btnStations.disabled = true;
  els.btnRefreshStations.disabled = true;
  els.stationsStatus.textContent = force ? "Atualizando postos..." : "Buscando postos...";

  try {
    const result = await fetchChargingStations(bbox, { force });
    if (token !== stationsToken) return;
    stations = result;
    stationsUpdatedAt = Date.now();
    renderFilteredStations();
  } catch (err) {
    if (token !== stationsToken) return;
    els.stationsStatus.textContent = "Falha ao buscar postos. Verifique conexão e tente novamente.";
    console.error(err);
  } finally {
    if (token === stationsToken) {
      stationsBusy = false;
      els.btnStations.disabled = !navigator.onLine;
      els.btnRefreshStations.disabled = !navigator.onLine;
    }
  }
}

function renderFilteredStations() {
  let filtered = filterStations(stations, stationFilters);
  const onRouteOnly = els.stationOnroute.checked && currentRoute && currentRoute.baseCoords;

  let routeIndex = null;
  if (currentRoute && currentRoute.baseCoords) {
    if (!currentRoute.baseIndex) {
      currentRoute.baseIndex = buildRouteIndex(currentRoute.baseCoords);
    }
    routeIndex = currentRoute.baseIndex;
  }

  if (onRouteOnly) {
    filtered = stationsNearRoute(filtered, routeIndex, 2);
  }

  const visible = searchStationsByText(filtered, els.stationSearch.value);
  renderStations(visible, stationPopupHtml);
  renderStationList(visible, els.stationSort.value, routeIndex, onRouteOnly);

  if (!stations.length) {
    els.stationsStatus.textContent = "Nenhum posto encontrado nesta área.";
    return;
  }

  if (!visible.length) {
    els.stationsStatus.textContent = onRouteOnly
      ? "Nenhum posto perto da rota com os filtros/busca atuais."
      : "Nenhum posto corresponde aos filtros/busca.";
    return;
  }

  const suffix = onRouteOnly ? " perto da rota" : "";
  const updated = stationsUpdatedAt
    ? ` · atualizado ${new Date(stationsUpdatedAt).toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
      })}`
    : "";
  const summary = stationSummary(visible);
  const notes = [];
  if (summary.free) notes.push(`${summary.free} grátis`);
  if (summary.fast) notes.push(`${summary.fast} rápido(s)`);
  if (summary.open24h) notes.push(`${summary.open24h} 24h`);
  const summaryNote = notes.length ? ` · ${notes.join(" · ")}` : "";
  const filterNote = describeStationFilters();
  els.stationsStatus.textContent =
    (visible.length === stations.length
      ? `${stations.length} posto(s) na área visível. Toque no mapa ou na lista.`
      : `${visible.length} de ${stations.length} posto(s)${suffix} após filtros/busca.`) +
    (filterNote ? ` · filtros: ${filterNote}` : "") +
    summaryNote +
    updated;
}

function describeStationFilters() {
  const bits = [];
  if (stationFilters.minPower > 0) bits.push(`≥${stationFilters.minPower} kW`);
  if (stationFilters.connector) bits.push(stationFilters.connector.toUpperCase());
  if (stationFilters.freeOnly) bits.push("grátis");
  if (stationFilters.open24h) bits.push("24h");
  const query = els.stationSearch.value.trim();
  if (query) bits.push(`busca "${query}"`);
  return bits.join(" · ");
}

function applyStationFilters() {
  stationFilters = {
    minPower: Number(els.stationPowerFilter.value) || 0,
    connector: els.stationConnectorFilter.value,
    freeOnly: els.stationFree.checked,
    open24h: els.station24h.checked,
  };
  prefs.stationMinPower = stationFilters.minPower;
  prefs.stationConnector = stationFilters.connector;
  prefs.stationFreeOnly = stationFilters.freeOnly;
  prefs.station24h = stationFilters.open24h;
  savePrefs(prefs);
  if (stations.length) renderFilteredStations();
  if (currentRoute) {
    els.stopsStatus.textContent = "Reprocurando postos com os novos filtros...";
    rebuildPlan();
  }
}

function applyStationFilterControls() {
  els.stationPowerFilter.value = String(stationFilters.minPower);
  els.stationConnectorFilter.value = stationFilters.connector;
  els.stationFree.checked = Boolean(stationFilters.freeOnly);
  els.station24h.checked = Boolean(stationFilters.open24h);
  els.stationSort.value = prefs.stationSort || "distance";
  els.stationOnroute.checked = Boolean(prefs.stationOnRoute);
}

els.btnStations.addEventListener("click", () => searchStations(false));
els.btnRefreshStations.addEventListener("click", () => searchStations(true));
els.stationPowerFilter.addEventListener("change", applyStationFilters);
els.stationConnectorFilter.addEventListener("change", applyStationFilters);
els.stationFree.addEventListener("change", applyStationFilters);
els.station24h.addEventListener("change", applyStationFilters);
const renderStationSearch = debounce(() => {
  if (stations.length) renderFilteredStations();
}, 140);

els.stationSearch.addEventListener("input", renderStationSearch);
els.stationSort.addEventListener("change", () => {
  prefs.stationSort = els.stationSort.value;
  savePrefs(prefs);
  if (stations.length) renderFilteredStations();
});
els.stationOnroute.addEventListener("change", () => {
  prefs.stationOnRoute = els.stationOnroute.checked;
  savePrefs(prefs);
  if (stations.length) renderFilteredStations();
});

function renderAlertList(alerts) {
  const filter = els.alertTypeFilter.value;
  const mode = els.alertSort ? els.alertSort.value : "priority";
  const userPos = getUserPosition();
  const filtered = filterAlerts(alerts, filter);
  const shown = mode === "distance" ? sortAlertsByDistance(filtered, userPos) : sortAlerts(filtered, mode);
  els.alertsList.innerHTML = "";
  const fragment = document.createDocumentFragment();

  if (!shown.length) {
    const empty = document.createElement("li");
    empty.className = "empty-state";
    empty.textContent = alerts.length ? "Nenhum alerta para este filtro." : "Nenhum alerta ativo.";
    fragment.appendChild(empty);
    els.alertsList.appendChild(fragment);
    return;
  }

  for (const alert of shown) {
    const type = ALERT_TYPES[alert.type];
    const li = document.createElement("li");
    li.className = "station-item";

    const name = document.createElement("span");
    name.className = "station-name";
    name.textContent = type ? `${type.code} · ${type.label}` : "Alerta";

    const meta = document.createElement("span");
    meta.className = "station-meta";
    let metaText = `há ${ageMinutes(alert)} min · some em ${minutesLeft(alert)} min`;
    if (userPos) {
      metaText += ` · ${distanceKm(userPos.lat, userPos.lng, alert.lat, alert.lng).toFixed(1)} km`;
    }
    meta.textContent = metaText;

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "alert-remove-btn";
    remove.dataset.id = alert.id;
    remove.setAttribute("aria-label", `Remover alerta de ${name.textContent}`);
    remove.textContent = "×";

    li.append(name, meta, remove);
    fragment.appendChild(li);
  }

  els.alertsList.appendChild(fragment);
}

function updateMuteButton() {
  if (!els.btnMuteAlerts) return;
  const mins = muteRemainingMinutes();
  const muted = mins > 0;
  els.btnMuteAlerts.textContent = muted ? `Reativar alertas (${mins} min)` : "Silenciar 15 min";
  els.btnMuteAlerts.setAttribute("aria-pressed", muted ? "true" : "false");
  els.btnMuteAlerts.setAttribute(
    "aria-label",
    muted ? `Reativar alertas; silenciados por ${mins} minutos` : "Silenciar alertas por 15 minutos"
  );
}

function refreshAlerts() {
  const alerts = getActiveAlerts();
  renderAlerts(alerts, alertPopupHtml);
  renderAlertList(alerts);
  updateMuteButton();

  if (!alerts.length) {
    els.alertsStatus.textContent = "Sem alertas ativos.";
    return;
  }

  const filter = els.alertTypeFilter.value;
  const filterMeta = ALERT_TYPES[filter];
  const stats = alertStats(alerts);
  const soon = stats.expiringSoon ? ` · ${stats.expiringSoon} expira(m) em até 30 min` : "";

  if (filter && filterMeta) {
    const shown = filterAlerts(alerts, filter).length;
    els.alertsStatus.textContent = `${shown} de ${alerts.length} alerta(s) · ${filterMeta.label}${soon}.`;
    return;
  }

  els.alertsStatus.textContent = `${alerts.length} alerta(s) ativo(s) neste momento${soon}.`;
}

function attachAlertReporters() {
  const report = (type) => {
    let pos = getUserPosition();
    let where = "na sua posição";
    if (!pos) {
      const center = getMap().getCenter();
      pos = { lat: center.lat, lng: center.lng };
      where = "no centro do mapa";
    }

    const created = addAlert({ type, lat: pos.lat, lng: pos.lng });
    if (!created) {
      els.alertsStatus.textContent = "Não foi possível registrar o alerta no navegador.";
      focusStatus(els.alertsStatus);
      return;
    }
    refreshAlerts();
    els.alertsStatus.textContent = `Alerta de ${ALERT_TYPES[type].label} reportado ${where}.`;
  };

  if (els.alertPardal) els.alertPardal.addEventListener("click", () => report("pardal"));
  if (els.alertPolicia) els.alertPolicia.addEventListener("click", () => report("policia"));
  if (els.alertAcidente) els.alertAcidente.addEventListener("click", () => report("acidente"));
  if (els.alertRadar) els.alertRadar.addEventListener("click", () => report("radar"));
  if (els.alertFiscalizacao) els.alertFiscalizacao.addEventListener("click", () => report("fiscalizacao"));
  if (els.alertAlagamento) els.alertAlagamento.addEventListener("click", () => report("alagamento"));
  if (els.alertObras) els.alertObras.addEventListener("click", () => report("obras"));
  if (els.alertBuraco) els.alertBuraco.addEventListener("click", () => report("buraco"));
}

function attachAlertControls() {
  if (els.btnRefreshAlerts) els.btnRefreshAlerts.addEventListener("click", refreshAlerts);
  if (els.btnMuteAlerts) {
    els.btnMuteAlerts.addEventListener("click", () => {
      const mins = muteRemainingMinutes();
      if (mins > 0) {
        if (!unmuteAlerts()) {
          els.alertsStatus.textContent = "Não foi possível reativar os alertas neste navegador.";
          updateMuteButton();
          return;
        }
        els.alertsStatus.textContent = "Alertas reativados.";
      } else {
        if (!muteAlerts(15)) {
          els.alertsStatus.textContent = "Não foi possível silenciar os alertas neste navegador.";
          updateMuteButton();
          return;
        }
        els.alertsStatus.textContent = "Alertas silenciados por 15 minutos.";
      }
      updateMuteButton();
    });
  }
  if (els.btnClearAlerts) {
    els.btnClearAlerts.addEventListener("click", () => {
      if (!removeKey("evrc.alerts")) {
        els.alertsStatus.textContent = "Não foi possível remover os alertas neste navegador.";
        return;
      }
      refreshAlerts();
      els.alertsStatus.textContent = "Alertas removidos.";
    });
  }

  document.addEventListener("click", (e) => {
    const btn = e.target.closest(".alert-remove-btn");
    if (!btn) return;
    const id = btn.dataset.id;
    if (!id) return;
    if (!removeAlert(id)) {
      els.alertsStatus.textContent = "Não foi possível remover o alerta neste navegador.";
      return;
    }
    refreshAlerts();
  });
}

function checkNearbyAlerts() {
  const pos = getUserPosition();
  if (!pos) return;
  updateRangeCircle();

  const near = nearestAlert(pos.lat, pos.lng, Number(prefs.alertRadiusKm) || 2);
  if (!near) return;

  const t = ALERT_TYPES[near.alert.type];
  els.alertsStatus.textContent = `${t.label} a ~${near.km.toFixed(1)} km à frente (reportado há ${ageMinutes(near.alert)} min).`;

  const now = Date.now();
  if (prefs.beepAlerts && !(lastBeep.id === near.alert.id && now - lastBeep.at < 2 * 60000)) {
    if (playBeep()) lastBeep = { id: near.alert.id, at: now };
  }

  if (!prefs.voiceAlerts || !isSpeechSupported()) return;

  if (lastVoice.id === near.alert.id && now - lastVoice.at < 5 * 60000) return;

  if (speakAlert(near.alert, near.km)) {
    lastVoice = { id: near.alert.id, at: now };
  }
}

function startAlertWatcher() {
  refreshAlerts();
  attachAlertReporters();
  attachAlertControls();
  checkNearbyAlerts();
  clearInterval(alertWatchTimer);
  alertWatchTimer = setInterval(() => {
    refreshAlerts();
    checkNearbyAlerts();
  }, 60000);
}

let currentRoute = null;
let planTimer = null;
let planToken = 0;
let routeToken = 0;
let lastTripProgress = null;
let lowBatteryWarned = false;
let tripLogged = false;
let tripStartedAt = 0;
let tripPausedMs = 0;
let tripPauseStartedAt = 0;

function updateRouteSummary() {
  if (!currentRoute) return;
  const chargeSec = Math.max(0, Number(currentRoute.chargeMin) || 0) * 60;
  const results = currentRoute.stopsResults || [];
  els.sumDistance.textContent = formatDistance(currentRoute.totalMeters);
  els.sumDuration.textContent = formatDuration(currentRoute.totalTime);
  els.sumTotalTime.textContent = formatDuration(currentRoute.totalTime + chargeSec);
  els.sumStops.textContent =
    currentRoute.stopsCount > 0
      ? `${currentRoute.stopsCount} · +${formatDuration(chargeSec)}`
      : "0 (carga atual)";

  const car = getCar(prefs);
  const usefulRange = getPlanningRange(prefs);
  const totalKm = currentRoute.totalMeters / 1000;
  const stats = planStats(results, {
    totalKm,
    kwh: car.kwh,
    autonomy: car.autonomy,
    pricePerKwh: prefs.pricePerKwh,
  });

  els.sumLeg.textContent = `${Math.round(stats.maxLegKm)} km`;
  els.sumLeg.classList.toggle("warn", stats.maxLegKm > usefulRange + 0.5);

  els.sumConsumption.textContent = `${stats.energyKwh.toFixed(1)} kWh · ${formatBRL(stats.energyCost)}`;
  els.sumEnergy.textContent = `${stats.totalEnergyKwh.toFixed(1)} kWh`;
  els.sumChargeEnergy.textContent = `${stats.chargeKwh.toFixed(1)} kWh`;
  els.sumDetour.textContent = stats.detourKm > 0.05 ? `${stats.detourKm.toFixed(1)} km` : "—";

  const charge = getChargePrefs(prefs);
  const stopsKm = results.filter((s) => s.station && s.chargeMin).map((s) => s.atKm);
  const arrivalPct = estimateBatteryPct({
    traveledKm: totalKm,
    totalKm,
    stopsKm,
    startPct: prefs.battery,
    departPct: charge.departPct,
    kwh: car.kwh,
    autonomy: car.autonomy,
  });
  // Mesmo número da linha do tempo e do gráfico.
  const profile = currentProfile();
  els.sumArrival.textContent = `${Math.round(profile ? profile.arrivalPct : arrivalPct)}%`;
  els.sumArrival.classList.toggle("warn", arrivalPct < charge.arrivePct);

  els.sumCost.textContent = formatBRL(stats.chargeCost);
  els.sumTotalCost.textContent = formatBRL(stats.totalCost);
  els.sumEta.textContent = formatEta(currentRoute.totalTime + chargeSec);
  els.routeSummary.classList.remove("hidden");
  renderBatteryChart();
}

// Perfil da bateria da rota atual (mesma regra do "Chega com").
function currentProfile() {
  if (!currentRoute) return null;
  const car = getCar(prefs);
  const charge = getChargePrefs(prefs);
  const results = currentRoute.stopsResults || [];
  return batteryProfile({
    totalKm: currentRoute.totalMeters / 1000,
    startPct: prefs.battery,
    departPct: charge.departPct,
    autonomyKm: car.autonomy,
    stopsKm: results.filter((s) => s.station && s.chargeMin).map((s) => s.atKm),
  });
}

// Redesenha o gráfico quando o card muda de largura (girar o celular,
// redimensionar a janela, painel virar gaveta).
let chartWidth = 0;
new ResizeObserver(
  debounce(() => {
    const w = els.batteryChart.clientWidth;
    if (!w || Math.abs(w - chartWidth) < 8 || !currentRoute) return;
    renderBatteryChart();
  }, 200)
).observe(els.batteryChart);

function renderBatteryChart() {
  chartWidth = els.batteryChart.clientWidth;
  const profile = currentProfile();
  if (!profile) return;
  const charge = getChargePrefs(prefs);
  // Desenha depois do layout, para o gráfico saber a própria largura.
  requestAnimationFrame(() => drawBatteryChart(els.batteryChart, profile, { reservePct: charge.arrivePct }));
  const note = els.batteryChartNote;
  if (profile.emptyAtKm != null) {
    note.textContent = `acaba no km ${Math.round(profile.emptyAtKm)}`;
    note.classList.add("warn");
  } else {
    note.textContent = `mínimo ${Math.round(profile.lowestPct)}%`;
    note.classList.toggle("warn", profile.lowestPct < charge.arrivePct);
  }
  els.batteryChart.setAttribute(
    "aria-label",
    `Bateria: sai com ${Math.round(prefs.battery)}%, mínimo de ${Math.round(profile.lowestPct)}% e chega com ${Math.round(profile.arrivalPct)}%.`
  );
}

// Linha do tempo da viagem: saída, cada parada de recarga e a chegada,
// com a carga prevista em cada ponto.
function timelineItem({ kind, node, title, meta, tags = [], side = "", sideNote = "" }) {
  const li = document.createElement("li");
  li.className = `tl-item tl-${kind}`;

  const dot = document.createElement("span");
  dot.className = "tl-node";
  dot.textContent = node;
  dot.setAttribute("aria-hidden", "true");

  const body = document.createElement("div");
  body.className = "tl-body";
  const name = document.createElement("span");
  name.className = "tl-title";
  name.textContent = title;
  const info = document.createElement("span");
  info.className = "tl-meta";
  info.textContent = meta;
  body.append(name, info);

  if (tags.length) {
    const wrap = document.createElement("div");
    wrap.className = "tl-tags";
    for (const tag of tags) {
      const t = document.createElement("span");
      t.className = `tag${tag.tone ? ` tag-${tag.tone}` : ""}`;
      t.textContent = tag.text;
      wrap.append(t);
    }
    body.append(wrap);
  }

  const aside = document.createElement("div");
  aside.className = "tl-side";
  if (side) {
    const strong = document.createElement("strong");
    strong.textContent = side;
    aside.append(strong);
  }
  if (sideNote) {
    const note = document.createElement("span");
    note.textContent = sideNote;
    aside.append(note);
  }

  li.append(dot, body, aside);
  return li;
}

function renderStopsList(results) {
  els.stopCount.textContent = String(results.length);
  els.stopsList.innerHTML = "";
  if (!currentRoute) return;

  const profile = currentProfile();
  const charge = getChargePrefs(prefs);
  const arriveAt = (km) => {
    const p = profile && profile.points.find((pt) => pt.kind === "arrive" && Math.abs(pt.km - km) < 0.01);
    return p ? Math.round(p.pct) : null;
  };
  const origin = currentRoute.origin || {};
  const fragment = document.createDocumentFragment();

  fragment.append(
    timelineItem({
      kind: "start",
      node: "●",
      title: origin.label ? shortLabel(origin.label) : getUserPosition() ? "Sua localização" : "Centro do mapa",
      meta: "Saída",
      side: `${Math.round(prefs.battery)}%`,
      sideNote: "bateria",
    })
  );

  for (const stop of results) {
    const s = stop.station;
    const pct = s ? arriveAt(stop.atKm) : null;
    const tags = [];
    if (s) {
      if (s.power) tags.push({ text: `${s.power} kW`, tone: s.power >= 50 ? "accent" : "" });
      if (Array.isArray(s.connectors) && s.connectors.length) tags.push({ text: s.connectors.join(" · ") });
      tags.push({
        text: stop.onRoute ? "na rota" : `desvio ~${Math.max(0, Number(stop.detourKm) || 0).toFixed(1)} km`,
      });
      if (stop.energyKwh != null) {
        tags.push({ text: stop.free ? "grátis" : `~${formatBRL(stopCostBRL(stop, prefs.pricePerKwh))}`, tone: stop.free ? "accent" : "" });
      }
      if (stop.movedBackKm > 0) {
        tags.push({ text: `antecipada ${Math.round(stop.movedBackKm)} km (sem posto mais à frente)`, tone: "warn" });
      }
    } else {
      tags.push({
        text: stop.filtersActive
          ? `nenhum posto compatível em ${stop.radiusKm || 20} km`
          : `nenhum posto em ${stop.radiusKm || 20} km`,
        tone: "warn",
      });
    }

    const li = timelineItem({
      kind: s ? "stop" : "missing",
      node: String(stop.n),
      title: s ? s.name : "Sem posto no raio",
      meta: `km ${Math.round(stop.atKm)}${pct != null ? ` · chega com ${pct}%` : ""}`,
      tags,
      side: s && stop.chargeMin ? `+${stop.chargeMin} min` : "",
      sideNote: s ? `até ${charge.departPct}%` : "",
    });

    if (s) {
      li.setAttribute("aria-label", `Parada ${stop.n}: ${s.name}, km ${Math.round(stop.atKm)}. Mostrar no mapa.`);
      makeActivatable(li, () => {
        const map = getMap();
        map.setView([s.lat, s.lon], Math.max(map.getZoom(), 16));
        map.eachLayer((layer) => {
          if (layer.getLatLng && layer.getLatLng().lat === s.lat && layer.getLatLng().lng === s.lon) {
            layer.openPopup();
          }
        });
        if (isMobileLayout()) setSheet("peek");
      });
    }
    fragment.append(li);
  }

  const destination = currentRoute.destination || {};
  const arrival = profile ? Math.round(profile.arrivalPct) : null;
  const chargeSec = Math.max(0, Number(currentRoute.chargeMin) || 0) * 60;
  fragment.append(
    timelineItem({
      kind: "end",
      node: "★",
      title: shortLabel(destination.label),
      meta: `Chegada · ${formatEta(currentRoute.totalTime + chargeSec)}`,
      side: arrival != null ? `${arrival}%` : "",
      sideNote: "bateria",
    })
  );

  els.stopsList.append(fragment);
}

function resetStopsPanel(message) {
  clearStops();
  els.stopsList.innerHTML = "";
  els.stopCount.textContent = "0";
  els.stopsStatus.textContent = message;
  els.sumStops.textContent = "—";
  els.sumTotalTime.textContent = "—";
  els.sumEnergy.textContent = "—";
  els.sumChargeEnergy.textContent = "—";
  els.sumDetour.textContent = "—";
  els.sumCost.textContent = "—";
  els.sumTotalCost.textContent = "—";
  els.sumArrival.textContent = "—";
  els.sumArrival.classList.remove("warn");
}

function applyBaseRoute() {
  if (!currentRoute) return false;
  const hadVia = Boolean(currentRoute.viaKey);
  currentRoute.coords = currentRoute.baseCoords || currentRoute.coords;
  currentRoute.totalMeters = currentRoute.baseMeters ?? currentRoute.totalMeters;
  currentRoute.totalTime = currentRoute.baseTime ?? currentRoute.totalTime;
  currentRoute.viaKey = "";
  const index = buildRouteIndex(currentRoute.coords);
  currentRoute.index = index;
  if (isTripActive()) updateRouteIndex(index);
  return hadVia;
}

async function showBaseRoute() {
  if (!currentRoute) return;
  const token = planToken;
  const origin = currentRoute.origin;
  const destination = currentRoute.destination;
  if (!origin || !destination) return;

  const fail = (err, label) => {
    console.warn(label, err);
    if (
      token !== planToken ||
      !currentRoute ||
      currentRoute.origin !== origin ||
      currentRoute.destination !== destination
    ) {
      return;
    }
    els.routeStatus.textContent =
      "Não foi possível desenhar a rota base. Toque em Traçar rota para tentar de novo.";
  };

  try {
    const routeM = await getRouteMod();
    if (token !== planToken || !currentRoute || currentRoute.origin !== origin || currentRoute.destination !== destination) return;
    routeM.traceRoute(origin, destination, {
      onError: (err) => fail(err, "Falha ao redesenhar a rota base:"),
    });
  } catch (err) {
    fail(err, "Falha ao carregar a rota base:");
  }
}

function viaKeyOf(via) {
  return via.map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`).join("|");
}

async function applyViaRoute(results, token) {
  const via = viaPointsFromStops(results);
  if (!via.length) {
    if (applyBaseRoute()) void showBaseRoute();
    return;
  }

  const key = viaKeyOf(via);

  if (currentRoute.viaKey === key && currentRoute.coords) {
    currentRoute.stopsResults = reprojectStops(results, currentRoute.coords);
    return;
  }

  const origin = currentRoute.origin;
  const destination = currentRoute.destination;
  if (!origin || !destination) {
    applyBaseRoute();
    return;
  }

  const routeM = await getRouteMod();
  if (token !== planToken) return;
  els.stopsStatus.textContent = "Ajustando a rota para passar pelos postos...";

  await new Promise((resolve) => {
    let settled = false;
    let timer = null;

    const finish = () => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve();
    };

    timer = setTimeout(() => {
      if (settled) return;
      if (token !== planToken) {
        finish();
        return;
      }
      console.warn("Rota via postos demorou demais; usando a rota direta.");
      applyBaseRoute();
      currentRoute.stopsResults = results;
      void showBaseRoute();
      finish();
    }, 20000);

    try {
      routeM.traceRoute(origin, destination, {
        via,
        onFound: (route) => {
          if (settled) return;
          if (token !== planToken) {
            finish();
            return;
          }
          currentRoute.coords = route.coordinates;
          currentRoute.totalMeters = route.summary.totalDistance;
          currentRoute.totalTime = route.summary.totalTime;
          currentRoute.viaKey = key;
          const index = buildRouteIndex(route.coordinates);
          currentRoute.index = index;
          if (isTripActive()) updateRouteIndex(index);
          currentRoute.stopsResults = reprojectStops(results, route.coordinates);
          finish();
        },
        onError: (err) => {
          if (settled) return;
          console.warn("Falha ao traçar rota via postos:", err);
          if (token === planToken) {
            applyBaseRoute();
            currentRoute.stopsResults = results;
            void showBaseRoute();
          }
          finish();
        },
      });
    } catch (err) {
      if (settled) return;
      console.warn("Falha ao iniciar rota via postos:", err);
      if (token === planToken) {
        applyBaseRoute();
        currentRoute.stopsResults = results;
        void showBaseRoute();
      }
      finish();
    }
  });
}

async function buildChargingPlan() {
  const token = ++planToken;

  if (!currentRoute) {
    resetStopsPanel("Aparece depois que você traçar uma rota.");
    return;
  }

  let routeM;
  try {
    routeM = await getRouteMod();
  } catch (err) {
    console.warn("Falha ao carregar o módulo de rota:", err);
    els.stopsStatus.textContent = "Não foi possível carregar o planejador de rota. Tente recarregar o app.";
    return;
  }
  if (token !== planToken) return;
  const car = getCar(prefs);
  const charge = getChargePrefs(prefs);
  const usefulRange = getPlanningRange(prefs);

  const baseCoords = currentRoute.baseCoords || currentRoute.coords;
  const baseMeters = currentRoute.baseMeters ?? currentRoute.totalMeters;

  const stops = routeM.planStops({
    coords: baseCoords,
    totalKm: baseMeters / 1000,
    autonomyKm: car.autonomy,
    // Já abaixo da reserva: a primeira parada fica logo no início.
    usefulRangeKm: Math.max(1, usefulRange),
    arrivePct: charge.arrivePct,
    departPct: charge.departPct,
  });

  if (!stops.length) {
    const hadVia = applyBaseRoute();
    resetStopsPanel(
      `Sem paradas: ${usefulRange} km de alcance (guardando a reserva) cobrem os ${formatDistance(baseMeters)} da rota.`
    );
    currentRoute.stopsCount = 0;
    currentRoute.chargeMin = 0;
    currentRoute.stopsResults = [];
    updateRouteSummary();
    renderStopsList([]);
    if (hadVia) void showBaseRoute();
    return;
  }

  const filtersActive =
    Boolean(stationFilters.connector) ||
    stationFilters.minPower > 0 ||
    stationFilters.freeOnly ||
    stationFilters.open24h;
  const filterNote = filtersActive ? " com os filtros ativos" : "";
  els.batteryChartNote.textContent = "calculando paradas…";
  els.batteryChartNote.classList.remove("warn");
  els.stopsStatus.textContent = `Procurando postos${filterNote} próximos de cada parada (${CHARGE.searchRadiusKm} km, estendendo para 20 km se vazio)...`;

  const stepKm =
    stops.length > 1
      ? stops[1].atKm - stops[0].atKm
      : car.autonomy * ((charge.departPct - charge.arrivePct) / 100);
  const placed = await placeStopsWithStations({
    coords: baseCoords,
    totalKm: baseMeters / 1000,
    firstKm: stops[0].atKm,
    stepKm,
    isCancelled: () => token !== planToken,
    findStation: async (lat, lng) => {
      try {
        return await findStationNear(lat, lng, CHARGE.searchRadiusKm, stationFilters);
      } catch (err) {
        console.warn("Falha ao buscar posto perto da parada:", err);
        return null;
      } finally {
        // Intervalo entre buscas para respeitar o limite de uso do Overpass.
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
    },
  });
  if (!placed || token !== planToken) return;

  const results = [];
  for (const stop of placed) {
    const station = stop.station;

    results.push({
      ...stop,
      station,
      filtersActive,
      radiusKm: station ? station.radiusKm : 20,
      detourKm: station ? station.detourKm : 0,
      chargeMin: station
        ? chargingMinutes(
            car.kwh,
            effectiveChargePower(station.power, prefs.maxChargeKw),
            charge.arrivePct,
            charge.departPct
          )
        : null,
      energyKwh: station
        ? chargingEnergyKwh(car.kwh, charge.arrivePct, charge.departPct)
        : null,
      free: station ? station.fee === "Grátis" : false,
      pricePerKwh: prefs.pricePerKwh,
    });
  }

  if (token !== planToken) return;

  const totalCharge = results.reduce((acc, r) => acc + (r.chargeMin || 0), 0);
  currentRoute.stopsCount = results.length;
  currentRoute.chargeMin = totalCharge;
  currentRoute.stopsResults = results;

  await applyViaRoute(results, token);
  if (token !== planToken) return;

  const finalResults = currentRoute.stopsResults || results;
  renderStops(finalResults, routeM.stopPopupHtml);
  renderStopsList(finalResults);
  updateRouteSummary();

  const totalKm = currentRoute.totalMeters / 1000;
  const stats = planStats(finalResults, {
    totalKm,
    kwh: car.kwh,
    autonomy: car.autonomy,
    pricePerKwh: prefs.pricePerKwh,
  });
  const arrivalPct = estimateBatteryPct({
    traveledKm: totalKm,
    totalKm,
    stopsKm: finalResults.filter((stop) => stop.station).map((stop) => stop.atKm),
    startPct: prefs.battery,
    departPct: charge.departPct,
    kwh: car.kwh,
    autonomy: car.autonomy,
  });
  const warnings = planWarnings({
    maxLegKm: stats.maxLegKm,
    usefulRangeKm: usefulRange,
    arrivalPct,
    arrivePct: charge.arrivePct,
    missing: stats.missing,
    stops: stats.total,
  });

  const missingHint = filtersActive && stats.missing ? " (filtros ativos — tente afrouxar)" : "";
  const routeNote = stats.onRoute ? ` · ${stats.onRoute} na rota` : "";
  const base = stats.missing
    ? `${stats.total} parada(s) planejada(s)${routeNote} · ${stats.missing} sem posto${missingHint}`
    : `${stats.total} parada(s) planejada(s)${routeNote} · +${formatDuration(stats.chargeMin * 60)} de recarga`;
  els.stopsStatus.textContent = `${base}${warnings.length ? ` · atenção: ${warnings.join(" · ")}` : ""}.`;
}

function rebuildPlan() {
  if (!currentRoute) return;
  planToken += 1;
  clearTimeout(planTimer);
  planTimer = setTimeout(buildChargingPlan, 250);
}

function refreshCostUi() {
  if (!currentRoute) return;
  const results = currentRoute.stopsResults || [];
  for (const s of results) s.pricePerKwh = prefs.pricePerKwh;
  updateRouteSummary();
  if (lastTripProgress && isTripActive()) renderTripProgress(lastTripProgress);
  if (!results.length) return;
  renderStopsList(results);
  const routeRef = currentRoute;
  getRouteMod()
    .then((routeM) => {
      if (currentRoute !== routeRef || currentRoute.stopsResults !== results) return;
      renderStops(results, routeM.stopPopupHtml);
    })
    .catch((err) => console.warn("Falha ao carregar mapa da rota:", err));
}

function resetTripUi(message) {
  try {
    stopTrip();
  } catch (e) {
    console.warn(e);
  }
  els.btnTrip.textContent = "Iniciar viagem";
  els.btnSimulate.textContent = "Simular viagem";
  els.btnPauseSim.textContent = "Pausar simulação";
  els.btnPauseSim.classList.add("hidden");
  els.tripBox.classList.add("hidden");
  els.progressFill.style.width = "0%";
  els.tripConsumption.textContent = "—";
  els.tripChargeMin.textContent = "—";
  els.tripChargeCost.textContent = "—";
  els.tripTotalCost.textContent = "—";
  els.tripBattery.textContent = "—";
  els.tripSpeed.textContent = "—";
  els.tripNextStop.textContent = "—";
  els.tripNextEta.textContent = "—";
  els.tripBattery.classList.remove("warn");
  els.tripStatus.textContent = message || "";
  lastTripProgress = null;
  lowBatteryWarned = false;
  tripLogged = false;
  tripStartedAt = 0;
  tripPausedMs = 0;
  tripPauseStartedAt = 0;
}

function renderTripProgress(progress) {
  if (!currentRoute) return;
  lastTripProgress = progress;

  if (prefs.followTrip && Number.isFinite(progress.lat) && Number.isFinite(progress.lng)) {
    getMap().panTo([progress.lat, progress.lng]);
  }
  if (prefs.showRange) updateRangeCircle();

  els.tripBox.classList.remove("hidden");
  els.progressFill.style.width = `${Math.min(100, Math.max(0, progress.percent)).toFixed(1)}%`;
  els.tripProgress.textContent = `${progress.traveledKm.toFixed(0)} de ${progress.totalKm.toFixed(0)} km (${progress.percent.toFixed(0)}%)`;
  els.tripRemaining.textContent = `${progress.remainingKm.toFixed(0)} km`;

  const pending = plannedPendingStops(currentRoute.stopsResults, progress.traveledKm);
  const pendingChargeMin = pending.reduce((acc, s) => acc + s.chargeMin, 0);
  const pendingChargeCost = pending.reduce(
    (acc, s) => acc + stopCostBRL(s, prefs.pricePerKwh),
    0
  );

  const nextStop = nextPlannedStop(currentRoute.stopsResults, progress.traveledKm);
  els.tripNextStop.textContent = nextStop
    ? `km ${Math.round(nextStop.atKm)} · faltam ${Math.max(0, Math.round(nextStop.atKm - progress.traveledKm))} km`
    : "—";
  els.tripChargeMin.textContent = pendingChargeMin ? formatDuration(pendingChargeMin * 60) : "—";

  const car = getCar(prefs);
  const energyKwh = energyForDistance(car.kwh, car.autonomy, progress.traveledKm);
  const energyCost = energyKwh * (Number(prefs.pricePerKwh) || 0);

  els.tripConsumption.textContent = `${energyKwh.toFixed(1)} kWh · ${formatBRL(energyCost)}`;
  els.tripChargeCost.textContent = pending.length ? formatBRL(pendingChargeCost) : "—";
  els.tripTotalCost.textContent = formatBRL(energyCost + pendingChargeCost);

  const pauseNow = tripPauseStartedAt ? Date.now() - tripPauseStartedAt : 0;
  const elapsed = tripStartedAt
    ? activeElapsedSec(tripStartedAt, tripPausedMs + pauseNow)
    : 0;
  els.tripSpeed.textContent =
    elapsed >= 1
      ? `${averageSpeedKmh(progress.traveledKm, elapsed).toFixed(0)} km/h · ${formatDuration(elapsed)}`
      : "—";

  const totalKm = Math.max(0, Number(currentRoute.totalMeters) / 1000 || 0);

  const nextEtaSec = stopEtaSeconds(nextStop, {
    traveledKm: progress.traveledKm,
    totalKm,
    totalTime: currentRoute.totalTime,
  });
  els.tripNextEta.textContent = nextEtaSec != null ? formatEta(nextEtaSec) : "—";

  const charge = getChargePrefs(prefs);
  const stopsKm = (currentRoute.stopsResults || [])
    .filter((s) => s.station && s.chargeMin)
    .map((s) => s.atKm);
  const batteryPct = estimateBatteryPct({
    traveledKm: progress.traveledKm,
    totalKm,
    stopsKm,
    startPct: prefs.battery,
    departPct: charge.departPct,
    kwh: car.kwh,
    autonomy: car.autonomy,
  });
  els.tripBattery.textContent = `${batteryPct.toFixed(0)}% (${((car.kwh * batteryPct) / 100).toFixed(1)} kWh)`;
  const lowBattery = batteryPct < charge.arrivePct;
  els.tripBattery.classList.toggle("warn", lowBattery);

  if (lowBattery && !lowBatteryWarned) {
    lowBatteryWarned = true;
    const warning = `Bateria estimada em ${batteryPct.toFixed(0)}%, abaixo do mínimo de chegada (${charge.arrivePct}%). Considere recarregar.`;
    els.tripStatus.textContent = warning;
    if (prefs.voiceAlerts) speakText(warning);
  } else if (!lowBattery) {
    lowBatteryWarned = false;
  }

  const driveSec = totalKm > 0 ? currentRoute.totalTime * (progress.remainingKm / totalKm) : 0;

  els.tripEta.textContent = formatEta(driveSec + pendingChargeMin * 60);

  if (progress.percent >= 99.5) logCompletedTrip();
}

function logCompletedTrip() {
  if (tripLogged || !currentRoute) return;
  tripLogged = true;

  const results = currentRoute.stopsResults || [];
  const totalKm = Math.max(0, Number(currentRoute.totalMeters) / 1000 || 0);
  if (!(totalKm > 0)) return;
  const car = getCar(prefs);
  const stats = planStats(results, {
    totalKm,
    kwh: car.kwh,
    autonomy: car.autonomy,
    pricePerKwh: prefs.pricePerKwh,
  });

  const savedTrip = addTrip({
    label: currentRoute.destination ? currentRoute.destination.label : "Destino",
    distanceKm: totalKm,
    durationSec: (Number(currentRoute.totalTime) || 0) + stats.chargeMin * 60,
    energyKwh: stats.energyKwh,
    costBRL: stats.totalCost,
    lat: currentRoute.destination ? currentRoute.destination.lat : null,
    lng: currentRoute.destination ? currentRoute.destination.lng : null,
  });

  renderHistory();
  if (savedTrip && savedTrip.saved === false) {
    els.historyStatus.textContent = "Viagem concluída, mas não foi possível salvar no histórico.";
    showToast("Não foi possível salvar a viagem no histórico.", "error");
  } else {
    els.historyStatus.textContent = "Viagem concluída salva no histórico.";
  }
}

async function recalcTrip() {
  const routeRef = currentRoute;
  const dest = routeRef && routeRef.destination;
  const pos = getUserPosition();
  if (!dest || !pos) return;

  const token = routeToken;
  els.tripStatus.textContent = "Você saiu da rota - recalculando...";

  try {
    const routeM = await getRouteMod();
    if (token !== routeToken || currentRoute !== routeRef) return;

    routeM.traceRoute({ lat: pos.lat, lng: pos.lng }, dest, {
      onFound: (route) => {
        if (token !== routeToken || currentRoute !== routeRef) return;
        currentRoute = {
          ...routeRef,
          origin: { lat: pos.lat, lng: pos.lng },
          coords: route.coordinates,
          baseCoords: route.coordinates,
          baseIndex: null,
          totalMeters: route.summary.totalDistance,
          baseMeters: route.summary.totalDistance,
          totalTime: route.summary.totalTime,
          baseTime: route.summary.totalTime,
          viaKey: "",
          stopsCount: 0,
          chargeMin: 0,
          stopsResults: [],
        };

        const index = buildRouteIndex(route.coordinates);
        currentRoute.index = index;
        updateRouteIndex(index);
        updateRouteSummary();
        if (stations.length) renderFilteredStations();
        buildChargingPlan();

        els.tripStatus.textContent = "Rota recalculada pela sua nova posição.";
      },
      onError: () => {
        if (token !== routeToken || currentRoute !== routeRef) return;
        resetDeviation();
        els.tripStatus.textContent = "Não foi possível recalcular a rota.";
      },
    });
  } catch (err) {
    if (token !== routeToken || currentRoute !== routeRef) return;
    resetDeviation();
    console.warn("Falha ao recalcular a rota:", err);
    els.tripStatus.textContent = "Não foi possível recalcular a rota.";
  }
}

els.btnTrip.addEventListener("click", async () => {
  if (isTripActive()) {
    resetTripUi("Viagem encerrada.");
    return;
  }

  if (!currentRoute || !currentRoute.coords || !currentRoute.coords.length) {
    els.tripStatus.textContent = "Trace uma rota antes de iniciar a viagem.";
    return;
  }

  const index = buildRouteIndex(currentRoute.coords);
  currentRoute.index = index;

  const started = startTrip({
    index,
    onProgress: renderTripProgress,
    onDeviate: recalcTrip,
    onStatus: (msg) => {
      els.tripStatus.textContent = msg;
    },
  });

  if (started) {
    tripLogged = false;
    lowBatteryWarned = false;
    tripStartedAt = Date.now();
    tripPausedMs = 0;
    tripPauseStartedAt = 0;
    els.btnTrip.textContent = "Encerrar viagem";
    els.tripStatus.textContent = "Acompanhando sua posição...";
  }
});

els.btnSimulate.addEventListener("click", () => {
  if (isTripActive()) {
    resetTripUi("Simulação encerrada.");
    return;
  }

  if (!currentRoute || !currentRoute.coords || currentRoute.coords.length < 2) {
    els.tripStatus.textContent = "Trace uma rota antes de simular a viagem.";
    return;
  }

  const index = buildRouteIndex(currentRoute.coords);
  currentRoute.index = index;

  const started = startSimulation({
    index,
    coords: currentRoute.coords,
    intervalMs: 400 / simulationMultiplier(prefs.simSpeed),
    onProgress: renderTripProgress,
    onDeviate: recalcTrip,
    onStatus: (msg) => {
      els.tripStatus.textContent = msg;
    },
    onComplete: () => {
      logCompletedTrip();
      els.btnSimulate.textContent = "Simular viagem";
      els.btnPauseSim.classList.add("hidden");
    },
  });

  if (started) {
    tripLogged = false;
    lowBatteryWarned = false;
    tripStartedAt = Date.now();
    tripPausedMs = 0;
    tripPauseStartedAt = 0;
    els.btnSimulate.textContent = "Parar simulação";
    els.btnPauseSim.textContent = "Pausar simulação";
    els.btnPauseSim.classList.remove("hidden");
    els.tripStatus.textContent = "Simulando viagem pela rota...";
  }
});

els.btnPauseSim.addEventListener("click", () => {
  if (isSimulationPaused()) {
    if (resumeSimulation()) {
      if (tripPauseStartedAt) {
        tripPausedMs += Date.now() - tripPauseStartedAt;
        tripPauseStartedAt = 0;
      }
      els.btnPauseSim.textContent = "Pausar simulação";
      els.tripStatus.textContent = "Simulação retomada.";
      if (lastTripProgress) renderTripProgress(lastTripProgress);
    }
    return;
  }

  if (pauseSimulation()) {
    tripPauseStartedAt = Date.now();
    els.btnPauseSim.textContent = "Retomar simulação";
    els.tripStatus.textContent = "Simulação pausada.";
    if (lastTripProgress) renderTripProgress(lastTripProgress);
  }
});

async function traceToDestination(destination) {
  pendingDestination = null;
  const token = ++routeToken;
  planToken += 1;
  clearTimeout(planTimer);
  setBusy(els.btnRoute, true);

  try {
    const routeM = await getRouteMod();
    if (token !== routeToken) return;

    // Origem digitada tem prioridade; sem ela, sai do GPS ou do centro do mapa.
    let typedOrigin = null;
    try {
      typedOrigin = await resolveOrigin(routeM);
    } catch (err) {
      if (token !== routeToken) return;
      setBusy(els.btnRoute, false);
      els.routeStatus.textContent =
        err && err.code === "ORIGIN_NOT_FOUND"
          ? "Origem não encontrada. Tente outro termo ou deixe vazio para sair de onde você está."
          : "Falha ao localizar a origem (rede).";
      focusStatus(els.routeStatus);
      return;
    }
    if (token !== routeToken) return;

    const userPos = getUserPosition();
    const map = getMap();
    const center = map.getCenter();
    const origin = typedOrigin
      ? { lat: typedOrigin.lat, lng: typedOrigin.lng, label: typedOrigin.label }
      : userPos
        ? { lat: userPos.lat, lng: userPos.lng }
        : { lat: center.lat, lng: center.lng };

    els.routeStatus.textContent = typedOrigin
      ? `Traçando rota de ${shortLabel(typedOrigin.label)} até ${destination.label}...`
      : userPos
        ? `Traçando rota até ${destination.label}...`
        : `Usando o centro do mapa como origem. Rota até ${destination.label}...`;

    routeM.traceRoute(origin, destination, {
      onFound: async (route) => {
        if (token !== routeToken) return;
        setBusy(els.btnRoute, false);
        currentRoute = {
          coords: route.coordinates,
          baseCoords: route.coordinates,
          totalMeters: route.summary.totalDistance,
          baseMeters: route.summary.totalDistance,
          totalTime: route.summary.totalTime,
          baseTime: route.summary.totalTime,
          origin,
          destination,
          viaKey: "",
          stopsCount: 0,
          chargeMin: 0,
          stopsResults: [],
        };
        els.routeStatus.textContent = typedOrigin
          ? `Rota de ${shortLabel(typedOrigin.label)} até ${destination.label}`
          : userPos
            ? `Rota até ${destination.label}`
            : `Rota até ${destination.label}, saindo do centro do mapa. Toque em "Minha localização" para sair de onde você está.`;
        focusStatus(els.routeStatus);
        fitBoundsToCoords(route.coordinates);
        showTab("tab-viagem");
        if (isMobileLayout()) setSheet("half");
        tripLogged = false;
        lowBatteryWarned = false;
        els.btnTrip.disabled = false;
        els.btnSimulate.disabled = false;
        els.btnSaveRoute.disabled = false;
        els.btnShare.disabled = false;
        els.btnCopySummary.disabled = false;
        els.btnFitRoute.disabled = false;
        saveLastDestination(destination);
        addRecentDestination(destination);
        renderRecentRoutes();
        updateRouteSummary();

        if (isTripActive()) {
          const index = buildRouteIndex(route.coordinates);
          currentRoute.index = index;
          updateRouteIndex(index);
        }

        buildChargingPlan();
        if (stations.length) renderFilteredStations();
      },
      onError: (err) => {
        if (token !== routeToken) return;
        setBusy(els.btnRoute, false);
        currentRoute = null;
        resetStopsPanel("Aparece depois que você traçar uma rota.");
        els.routeStatus.textContent = "Não foi possível traçar a rota. Verifique o destino e tente novamente.";
        focusStatus(els.routeStatus);
        els.routeSummary.classList.add("hidden");
        els.btnSaveRoute.disabled = true;
        els.btnSimulate.disabled = true;
        els.btnTrip.disabled = true;
        els.btnShare.disabled = true;
        els.btnCopySummary.disabled = true;
        els.btnFitRoute.disabled = true;
        console.error("Erro de rota:", err);
      },
    });
  } catch (err) {
    if (token !== routeToken) return;
    setBusy(els.btnRoute, false);
    els.routeStatus.textContent = "Não foi possível traçar a rota.";
    focusStatus(els.routeStatus);
    showToast("Não foi possível traçar a rota.", "error");
    console.error(err);
  }
}

// Converte o texto do campo Origem em coordenadas (null = sem origem digitada).
async function resolveOrigin(routeM) {
  const text = els.routeOrigin.value.trim();
  if (!text) return null;
  if (pendingOrigin && pendingOrigin.label === text) return pendingOrigin;
  const found = await routeM.geocode(text);
  if (!found) {
    const err = new Error("Origem não encontrada.");
    err.code = "ORIGIN_NOT_FOUND";
    throw err;
  }
  pendingOrigin = { lat: found.lat, lng: found.lng, label: text };
  return pendingOrigin;
}

async function traceTo(query) {
  pendingDestination = null;
  const token = ++routeToken;
  let routed = false;
  setBusy(els.btnRoute, true);
  els.routeStatus.textContent = "Localizando destino...";

  try {
    const routeM = await getRouteMod();
    if (token !== routeToken) return;
    const destination = await routeM.geocode(query);
    if (token !== routeToken) return;
    if (!destination) {
      els.routeStatus.textContent = "Destino não encontrado. Tente outro termo.";
      focusStatus(els.routeStatus);
      return;
    }
    routed = true;
    await traceToDestination(destination);
  } catch (err) {
    if (token !== routeToken) return;
    routed = false;
    els.routeStatus.textContent = "Falha ao localizar o destino (rede).";
    focusStatus(els.routeStatus);
    console.error(err);
  } finally {
    if (token === routeToken && !routed) setBusy(els.btnRoute, false);
  }
}

// Sugestões enquanto digita. Ficam antes do "Enter traça a rota" para que
// Enter numa sugestão destacada escolha a sugestão.
function mapCenter() {
  const c = getMap().getCenter();
  return { lat: c.lat, lng: c.lng };
}

function fetchPlaceSuggestions(query, signal) {
  return suggestPlaces(query, { near: getUserPosition() || mapCenter(), signal });
}

function recentSuggestions(query) {
  if (query) return [];
  return getRecentDestinations()
    .slice(0, 4)
    .map((d) => ({ lat: d.lat, lng: d.lng, label: d.label, title: shortLabel(d.label), subtitle: "Recente", recent: true }));
}

attachAutocomplete(els.routeDest, els.destSuggestions, {
  fetchSuggestions: fetchPlaceSuggestions,
  extraOptions: recentSuggestions,
  onPick: (place) => {
    els.routeDest.value = place.label;
    traceToDestination({ lat: place.lat, lng: place.lng, label: place.label });
  },
});

attachAutocomplete(els.routeOrigin, els.originSuggestions, {
  fetchSuggestions: fetchPlaceSuggestions,
  extraOptions: (query) => [
    { here: true, title: "Minha localização", subtitle: getUserPosition() ? "GPS ativo" : "Usa o GPS do aparelho" },
    ...recentSuggestions(query),
  ],
  onPick: (place) => {
    if (place.here) {
      els.routeOrigin.value = "";
      pendingOrigin = null;
      if (!getUserPosition()) els.btnLocate.click();
    } else {
      els.routeOrigin.value = place.label;
      pendingOrigin = { lat: place.lat, lng: place.lng, label: place.label };
    }
    if (els.routeDest.value.trim()) els.btnRoute.click();
    else els.routeDest.focus();
  },
});

els.routeOrigin.addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
  event.preventDefault();
  if (els.routeDest.value.trim()) els.btnRoute.click();
  else els.routeDest.focus();
});

// Inverte origem e destino (a volta da viagem).
els.btnSwap.addEventListener("click", () => {
  const originText = els.routeOrigin.value.trim();
  const destText = els.routeDest.value.trim();
  const routeDest = currentRoute ? currentRoute.destination : null;
  const knownDest = pendingDestination || (routeDest && routeDest.label === destText ? routeDest : null);
  const knownOrigin = pendingOrigin && pendingOrigin.label === originText ? pendingOrigin : null;

  // Origem vazia (GPS ou centro do mapa) vira um destino com coordenadas.
  let newDest = knownOrigin;
  let newDestText = originText;
  if (!originText && currentRoute && currentRoute.origin) {
    newDestText = getUserPosition() ? "Minha localização" : "Ponto de partida";
    newDest = { lat: currentRoute.origin.lat, lng: currentRoute.origin.lng, label: newDestText };
  }

  els.routeOrigin.value = destText;
  pendingOrigin = knownDest && destText ? { lat: knownDest.lat, lng: knownDest.lng, label: destText } : null;
  els.routeDest.value = newDestText;
  pendingDestination = newDest;

  if (newDestText) els.btnRoute.click();
  else els.routeDest.focus();
});

els.btnRoute.addEventListener("click", () => {
  const query = els.routeDest.value.trim();
  if (!query) {
    els.routeStatus.textContent = "Informe um destino para traçar a rota.";
    return;
  }
  if (pendingDestination && query === pendingDestination.label) {
    const destination = pendingDestination;
    pendingDestination = null;
    traceToDestination(destination);
    return;
  }
  traceTo(query);
});

els.routeDest.addEventListener("input", () => {
  pendingDestination = null;
});

els.routeDest.addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
  event.preventDefault();
  els.btnRoute.click();
});

function renderFavorites() {
  const favorites = getFavorites().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  els.favCount.textContent = String(favorites.length);
  els.favList.innerHTML = "";

  if (!favorites.length) {
    els.favStatus.textContent = "Nenhum favorito salvo ainda.";
    return;
  }

  els.favStatus.textContent = `${favorites.length} destino(s) salvo(s). Toque para traçar.`;

  const fragment = document.createDocumentFragment();

  for (const fav of favorites) {
    const li = document.createElement("li");
    li.className = "station-item fav-item";

    const info = document.createElement("div");
    info.className = "fav-info";

    const name = document.createElement("span");
    name.className = "station-name";
    name.textContent = fav.name;

    const meta = document.createElement("span");
    meta.className = "station-meta";
    meta.textContent = fav.label;

    info.append(name, meta);

    const remove = document.createElement("button");
    remove.className = "fav-remove-btn";
    remove.type = "button";
    remove.title = "Remover favorito";
    remove.setAttribute("aria-label", `Remover favorito ${fav.name}`);
    remove.textContent = "×";
    remove.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!removeFavorite(fav.id)) {
        els.favStatus.textContent = "Não foi possível remover o favorito.";
        return;
      }
      renderFavorites();
    });

    li.append(info, remove);

    makeActivatable(info, () => {
      els.routeDest.value = fav.label;
      traceToDestination({ lat: fav.lat, lng: fav.lng, label: fav.label });
    });

    fragment.appendChild(li);
  }

  els.favList.appendChild(fragment);
}

function renderRecentRoutes() {
  const recent = getRecentDestinations();
  els.recentRoutes.innerHTML = "";
  els.recentRoutes.classList.toggle("hidden", recent.length === 0);
  const fragment = document.createDocumentFragment();

  for (const dest of recent) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "chip";
    chip.textContent = shortLabel(dest.label);
    chip.title = dest.label;
    chip.setAttribute("aria-label", `Traçar rota para ${dest.label}`);
    chip.addEventListener("click", () => {
      els.routeDest.value = dest.label;
      traceToDestination({ lat: dest.lat, lng: dest.lng, label: dest.label });
    });
    fragment.appendChild(chip);
  }

  if (recent.length) {
    const clear = document.createElement("button");
    clear.type = "button";
    clear.className = "chip chip-clear";
    clear.textContent = "Limpar";
    clear.setAttribute("aria-label", "Limpar rotas recentes");
    clear.addEventListener("click", () => {
      if (!clearRecentDestinations()) {
        els.routeStatus.textContent = "Não foi possível limpar as rotas recentes neste navegador.";
        return;
      }
      renderRecentRoutes();
      els.routeStatus.textContent = "Rotas recentes limpas.";
    });
    fragment.appendChild(clear);
  }

  els.recentRoutes.appendChild(fragment);
}

function renderHistory() {
  const trips = getTrips();
  els.historyCount.textContent = String(trips.length);
  els.tripHistory.innerHTML = "";

  if (!trips.length) {
    els.historyStatus.textContent = "Nenhuma viagem concluída ainda.";
    return;
  }

  els.historyStatus.textContent = `${trips.length} viagem(ns) salva(s).`;

  const totals = trips.reduce(
    (acc, trip) => ({
      km: acc.km + (Number(trip.distanceKm) || 0),
      kwh: acc.kwh + (Number(trip.energyKwh) || 0),
      cost: acc.cost + (Number(trip.costBRL) || 0),
    }),
    { km: 0, kwh: 0, cost: 0 }
  );
  els.historyStatus.textContent = `${trips.length} viagem(ns) · ${Math.round(totals.km)} km · ${totals.kwh.toFixed(1)} kWh · ${formatBRL(totals.cost)}`;

  const fragment = document.createDocumentFragment();

  for (const trip of trips) {
    const li = document.createElement("li");
    li.className = "station-item";

    const name = document.createElement("span");
    name.className = "station-name";
    name.textContent = shortLabel(trip.label);

    const meta = document.createElement("span");
    meta.className = "station-meta";
    const ended = new Date(trip.endedAt);
    const date = `${ended.toLocaleDateString("pt-BR")} ${ended.toLocaleTimeString("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
    })}`;
    const parts = [date, `${Math.round(trip.distanceKm)} km`];
    if (trip.durationSec) parts.push(formatDuration(trip.durationSec));
    if (trip.energyKwh) parts.push(`${trip.energyKwh.toFixed(1)} kWh`);
    if (trip.costBRL) parts.push(formatBRL(trip.costBRL));
    meta.textContent = parts.join(" · ");

    li.append(name, meta);

    if (Number.isFinite(trip.lat) && Number.isFinite(trip.lng)) {
      makeActivatable(li, () => {
        els.routeDest.value = trip.label;
        traceToDestination({ lat: trip.lat, lng: trip.lng, label: trip.label });
      });
    }

    fragment.appendChild(li);
  }

  els.tripHistory.appendChild(fragment);
}

function saveCurrentDestination() {
  if (!currentRoute || !currentRoute.destination) {
    els.favStatus.textContent = "Trace uma rota antes de salvar o destino.";
    return;
  }

  const dest = currentRoute.destination;
  const { duplicate, error } = addFavorite({
    name: shortLabel(dest.label),
    label: dest.label,
    lat: dest.lat,
    lng: dest.lng,
  });

  renderFavorites();

  if (error === "invalid") {
    els.favStatus.textContent = "Destino inválido: não foi possível salvar.";
    return;
  }
  if (error === "limit") {
    els.favStatus.textContent = "Limite de favoritos atingido. Remova algum antes de salvar.";
    return;
  }
  if (error === "storage") {
    els.favStatus.textContent = "Sem espaço no navegador para salvar o favorito.";
    return;
  }

  els.favStatus.textContent = duplicate
    ? "Esse destino já está nos favoritos."
    : "Destino salvo nos favoritos.";
}

els.btnSaveRoute.addEventListener("click", saveCurrentDestination);

els.btnClearRoute.addEventListener("click", async () => {
  const token = ++routeToken;
  currentRoute = null;
  clearTimeout(planTimer);
  planToken += 1;
  setBusy(els.btnRoute, false);
  let routeCleared = true;
  try {
    const routeM = await getRouteMod();
    if (token !== routeToken) return;
    routeM.clearRoute();
  } catch (e) {
    if (token !== routeToken) return;
    routeCleared = false;
    console.warn(e);
  }
  resetStopsPanel("Aparece depois que você traçar uma rota.");
  els.routeSummary.classList.add("hidden");
  const clearedLast = clearLastDestination();
  if (!routeCleared) {
    els.routeStatus.textContent =
      "Rota removida do painel, mas não foi possível apagar o traçado do mapa.";
  } else if (!clearedLast) {
    els.routeStatus.textContent = "Rota limpa, mas não foi possível apagar a última rota salva.";
  } else {
    els.routeStatus.textContent = els.routeOrigin.value.trim()
      ? "Rota limpa."
      : "Rota limpa. Origem: sua localização (ou centro do mapa).";
  }
  els.btnTrip.disabled = true;
  els.btnSaveRoute.disabled = true;
  els.btnSimulate.disabled = true;
  els.btnShare.disabled = true;
  els.btnCopySummary.disabled = true;
  els.btnFitRoute.disabled = true;
  resetTripUi("");
  if (stations.length) renderFilteredStations();
});

populateCarSelect();
renderCarPanel();
renderFavorites();
renderRecentRoutes();
renderHistory();
applyStationFilterControls();
updateStorageStatus();

const lastRoute = getLastDestination();
if (lastRoute) {
  els.routeDest.value = lastRoute.label;
  pendingDestination = lastRoute;
  els.routeStatus.textContent = `Última rota: ${lastRoute.label}. Toque em "Traçar rota" para retomar.`;
}

const shared = parseShareParams(window.location.search);
if (shared) {
  els.routeDest.value = shared.label;
  pendingDestination = shared;
  els.routeStatus.textContent = `Rota compartilhada: ${shared.label}. Toque em "Traçar rota" para carregar.`;
}

const action = new URLSearchParams(window.location.search).get("action");
const scrollMode =
  window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ? "auto"
    : "smooth";
if (action === "route") {
  els.routeDest.focus();
} else if (action === "favorites") {
  reveal(els.favList);
  els.favList.scrollIntoView({ behavior: scrollMode, block: "start" });
} else if (action === "alerts") {
  reveal(els.alertsList);
  els.alertsList.scrollIntoView({ behavior: scrollMode, block: "start" });
} else if (action === "history") {
  reveal(els.tripHistory);
  els.tripHistory.scrollIntoView({ behavior: scrollMode, block: "start" });
}

function updateNetworkStatus() {
  const online = navigator.onLine;
  els.netStatus.textContent = online
    ? "Online"
    : "Offline — buscas de postos e rotas podem falhar.";
  els.netStatus.classList.toggle("warn", !online);
  if (!stationsBusy) {
    els.btnStations.disabled = !online;
    els.btnRefreshStations.disabled = !online;
  }
}

window.addEventListener("online", updateNetworkStatus);
window.addEventListener("offline", updateNetworkStatus);
updateNetworkStatus();

async function copyText(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (err) {
    console.warn("Clipboard indisponível:", err);
  }

  let area = null;
  try {
    area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    return document.execCommand("copy");
  } catch (err) {
    console.warn("Não foi possível copiar:", err);
    return false;
  } finally {
    if (area) area.remove();
  }
}

function updateStorageStatus(prefix) {
  const used = formatBytes(storageUsageBytes());
  els.dataStatus.textContent = `${prefix ? `${prefix} · ` : ""}Armazenamento usado: ${used}.`;
}

els.btnShare.addEventListener("click", async () => {
  if (!currentRoute || !currentRoute.destination) {
    els.routeStatus.textContent = "Trace uma rota antes de compartilhar.";
    return;
  }

  const url = buildShareUrl(currentRoute.destination, window.location.href);
  if (!url) {
    els.routeStatus.textContent = "Não foi possível gerar o link da rota.";
    showToast("Link da rota inválido.", "error");
    return;
  }

  const text = buildShareText({
    label: currentRoute.destination.label,
    distanceText: els.sumDistance.textContent,
    etaText: els.sumEta.textContent,
  });

  if (navigator.share) {
    try {
      await navigator.share({
        title: "EV Route Charger",
        text,
        url,
      });
      els.routeStatus.textContent = "Rota compartilhada.";
      return;
    } catch (err) {
      if (err && err.name === "AbortError") {
        els.routeStatus.textContent = "Compartilhamento cancelado.";
        return;
      }
      console.warn("Web Share indisponível, usando cópia:", err);
    }
  }

  const ok = await copyText(`${text}\n${url}`);
  els.routeStatus.textContent = ok
    ? "Link e resumo da rota copiados. Cole para compartilhar."
    : `Copie o link: ${url}`;
});

els.btnCopySummary.addEventListener("click", async () => {
  if (!currentRoute || !currentRoute.destination) {
    els.routeStatus.textContent = "Trace uma rota antes de copiar o resumo.";
    return;
  }

  const text = [
    `Rota até ${currentRoute.destination.label}`,
    `Distância: ${els.sumDistance.textContent}`,
    `Tempo de rota: ${els.sumDuration.textContent}`,
    `Tempo total: ${els.sumTotalTime.textContent}`,
    `Paradas: ${els.sumStops.textContent}`,
    `Consumo: ${els.sumConsumption.textContent}`,
    `Custo total: ${els.sumTotalCost.textContent}`,
    `Chegada: ${els.sumEta.textContent}`,
  ].join("\n");

  const ok = await copyText(text);
  els.routeStatus.textContent = ok
    ? "Resumo da rota copiado."
    : "Não foi possível copiar o resumo.";
});

els.btnFitRoute.addEventListener("click", () => {
  if (!currentRoute || !currentRoute.coords) {
    els.routeStatus.textContent = "Trace uma rota antes de centralizar.";
    return;
  }
  fitBoundsToCoords(currentRoute.coords);
});

els.btnClearHistory.addEventListener("click", () => {
  if (!window.confirm("Apagar todo o histórico de viagens concluídas?")) return;
  if (!clearTrips()) {
    els.historyStatus.textContent = "Não foi possível limpar o histórico de viagens.";
    showToast("Não foi possível limpar o histórico.", "error");
    return;
  }
  renderHistory();
  updateStorageStatus("Histórico de viagens limpo");
});

els.btnExport.addEventListener("click", () => {
  const payload = exportData();
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  // Horário local de quem baixou (toISOString daria o horário UTC).
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}-${pad(now.getMinutes())}`;
  a.download = `ev-route-charger-${stamp}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  updateStorageStatus(`Backup exportado · ${describeBackup(summarizeBackup(payload))}`);
  showToast("Backup exportado.", "success");
});

els.btnImport.addEventListener("click", () => els.importFile.click());

els.btnClearStationCache.addEventListener("click", () => {
  clearStationsCache();
  stationsUpdatedAt = 0;
  els.stationsStatus.textContent = "Cache de postos limpo. A próxima busca vai à rede.";
  showToast("Cache de postos limpo.");
});

els.btnClearStationSearch.addEventListener("click", () => {
  renderStationSearch.cancel();
  els.stationSearch.value = "";
  els.stationPowerFilter.value = "0";
  els.stationConnectorFilter.value = "";
  els.stationFree.checked = false;
  els.station24h.checked = false;
  els.stationOnroute.checked = false;
  prefs.stationOnRoute = false;
  applyStationFilters();
  els.stationsStatus.textContent = "Busca e filtros de postos limpos.";
  showToast("Busca e filtros de postos limpos.");
});

els.btnReset.addEventListener("click", () => {
  if (
    !window.confirm(
      "Apagar todos os dados salvos (preferências, favoritos, alertas, rotas, histórico, mapa e tema)?"
    )
  ) {
    return;
  }
  if (!clearAllData()) {
    els.dataStatus.textContent = "Não foi possível apagar todos os dados salvos neste navegador.";
    showToast("Falha ao apagar os dados.", "error");
    return;
  }
  window.location.reload();
});

els.importFile.addEventListener("change", async () => {
  const file = els.importFile.files && els.importFile.files[0];
  if (!file) return;

  if (file.size > 2 * 1024 * 1024) {
    els.dataStatus.textContent = "Arquivo muito grande: use um backup de até 2 MB.";
    els.importFile.value = "";
    return;
  }

  try {
    const payload = JSON.parse(await file.text());
    const summary = summarizeBackup(payload);
    if (!window.confirm(`Importar backup com ${describeBackup(summary)}? Os dados atuais serão substituídos.`)) {
      els.dataStatus.textContent = "Importação cancelada.";
      return;
    }

    const result = importData(payload, { merge: false });
    if (!result.ok) {
      els.dataStatus.textContent = `Falha ao importar: ${result.error}`;
      showToast("Falha ao importar o backup.", "error");
      return;
    }

    const importedTheme = readTheme();
    applyTheme(importedTheme);

    prefs = getPrefs();
    stationFilters = {
      minPower: Number(prefs.stationMinPower) || 0,
      connector: prefs.stationConnector || "",
      freeOnly: Boolean(prefs.stationFreeOnly),
      open24h: Boolean(prefs.station24h),
    };
    renderCarPanel();
    applyStationFilterControls();
    renderFavorites();
    renderRecentRoutes();
    renderHistory();
    refreshAlerts();
    if (currentRoute) rebuildPlan();
    updateStorageStatus(`Dados importados (${result.count} bloco(s)) · ${describeBackup(summary)}`);
    showToast(`Dados importados (${result.count} bloco(s)).`, "success");
  } catch (err) {
    els.dataStatus.textContent = "Arquivo JSON inválido.";
    showToast("Arquivo JSON inválido.", "error");
    console.error(err);
  } finally {
    els.importFile.value = "";
  }
});

if (prefs.voiceAlerts && !isSpeechSupported()) {
  prefs.voiceAlerts = false;
  savePrefs(prefs);
  els.voiceAlerts.checked = false;
}

if (!isSpeechSupported()) {
  els.btnTestVoice.disabled = true;
  els.btnTestVoice.title = "Navegador sem suporte a voz";
}

document.addEventListener("keydown", (e) => {
  const target = e.target;
  const tag = target && target.tagName ? target.tagName.toLowerCase() : "";
  const typing =
    tag === "input" || tag === "textarea" || tag === "select" || (target && target.isContentEditable);

  if (e.key === "Escape") {
    if (typing) {
      target.blur();
      return;
    }
    if (currentRoute) els.btnClearRoute.click();
    return;
  }

  if (typing || e.ctrlKey || e.metaKey || e.altKey) return;

  if (e.key === "/") {
    e.preventDefault();
    reveal(els.stationSearch);
    els.stationSearch.focus();
  } else if (e.key === "d" || e.key === "D") {
    e.preventDefault();
    els.routeDest.focus();
  } else if (e.key === "?") {
    e.preventDefault();
    if (els.shortcutsHelp) {
      reveal(els.shortcutsHelp);
      els.shortcutsHelp.open = true;
      els.shortcutsHelp.scrollIntoView({ behavior: scrollMode, block: "start" });
    }
  }
});

let deferredInstallPrompt = null;

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  els.btnInstall.classList.remove("hidden");
});

els.btnInstall.addEventListener("click", async () => {
  if (!deferredInstallPrompt) return;
  const prompt = deferredInstallPrompt;
  deferredInstallPrompt = null;
  try {
    await prompt.prompt();
    await prompt.userChoice;
  } catch (err) {
    console.warn("Instalação indisponível:", err);
  }
  els.btnInstall.classList.add("hidden");
});

window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  els.btnInstall.classList.add("hidden");
});

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("./sw.js")
      .then((registration) => {
        const showUpdate = () => {
          if (els.swUpdate) els.swUpdate.classList.remove("hidden");
        };

        if (registration.waiting && navigator.serviceWorker.controller) showUpdate();

        registration.addEventListener("updatefound", () => {
          const worker = registration.installing;
          if (!worker) return;
          worker.addEventListener("statechange", () => {
            if (worker.state === "installed" && navigator.serviceWorker.controller) showUpdate();
          });
        });
      })
      .catch((err) => {
        console.warn("Falha ao registrar o service worker:", err);
      });
  });

  let reloading = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloading) return;
    reloading = true;
    window.location.reload();
  });

  if (els.btnReloadApp) {
    els.btnReloadApp.addEventListener("click", () => {
      navigator.serviceWorker
        .getRegistration()
        .then((registration) => {
          if (registration && registration.waiting) {
            registration.waiting.postMessage("SKIP_WAITING");
          } else {
            window.location.reload();
          }
        })
        .catch(() => window.location.reload());
    });
  }
}

window.EVRC = {
  processPosition,
  isTripActive,
  getRoute: () => currentRoute,
};

startAlertWatcher();
