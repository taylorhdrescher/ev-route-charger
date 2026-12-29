import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { ALERT_COLORS } from "./alerts.js";
import { escapeHtml, isValidLatLng, sanitizeMapView } from "./utils.js";
import { readJson, writeJson } from "./storage.js";
import { mapPadding } from "./ui.js";

let map = null;

const VIEW_KEY = "evrc.mapView";

function loadSavedView() {
  return sanitizeMapView(readJson(VIEW_KEY, null));
}

function saveView() {
  if (!map) return;
  const center = map.getCenter();
  writeJson(VIEW_KEY, { lat: center.lat, lng: center.lng, zoom: map.getZoom() });
}

export function initMap(containerId = "map") {
  if (map) return map;

  const saved = loadSavedView();
  map = L.map(containerId, {
    center: saved ? [saved.lat, saved.lng] : [-23.5505, -46.6333],
    zoom: saved ? saved.zoom : 12,
    zoomControl: true,
    zoomSnap: 0.5,
  });

  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map);

  L.control.scale({ position: "bottomleft", imperial: false }).addTo(map);

  map.on("moveend", saveView);
  map.on("zoomend", saveView);

  return map;
}

export function getMap() {
  return map;
}

export function fitBoundsToCoords(coords) {
  if (!map || !Array.isArray(coords) || coords.length < 2) return false;
  const latlngs = coords
    .map((c) => (Array.isArray(c) ? [c[0], c[1]] : [c.lat, c.lng]))
    .filter(([lat, lng]) => isValidLatLng(lat, lng));
  if (latlngs.length < 2) return false;
  const { topLeft, bottomRight } = mapPadding();
  map.fitBounds(L.latLngBounds(latlngs), { paddingTopLeft: topLeft, paddingBottomRight: bottomRight });
  return true;
}

let userMarker = null;
let rangeCircle = null;
let tempMarker = null;

export function showTempPoint(lat, lng) {
  if (!map || !isValidLatLng(lat, lng)) return false;
  const numLat = Number(lat);
  const numLng = Number(lng);
  if (!tempMarker) {
    tempMarker = L.marker([numLat, numLng]).addTo(map);
  } else {
    tempMarker.setLatLng([numLat, numLng]);
  }

  tempMarker
    .bindPopup(
      `<div class="station-popup">
        <div class="station-popup-title">Ponto no mapa</div>
        <div>${numLat.toFixed(5)}, ${numLng.toFixed(5)}</div>
        <button class="btn btn-secondary map-dest-btn" type="button" data-map-lat="${numLat}" data-map-lng="${numLng}">Definir como destino</button>
      </div>`
    )
    .openPopup();
  return true;
}

export function clearTempPoint() {
  if (tempMarker && map) {
    map.removeLayer(tempMarker);
    tempMarker = null;
  }
}

export function showRangeCircle(lat, lng, km) {
  if (!map || !isValidLatLng(lat, lng)) return false;
  const kmValue = Number(km);
  if (!Number.isFinite(kmValue) || kmValue <= 0) {
    clearRangeCircle();
    return false;
  }
  const meters = kmValue * 1000;

  if (!rangeCircle) {
    rangeCircle = L.circle([Number(lat), Number(lng)], {
      radius: meters,
      color: "#3b82f6",
      weight: 1,
      fillColor: "#3b82f6",
      fillOpacity: 0.06,
      dashArray: "6 6",
      bubblingMouseEvents: false,
    }).addTo(map);
  } else {
    rangeCircle.setLatLng([Number(lat), Number(lng)]).setRadius(meters);
  }
  return true;
}

export function clearRangeCircle() {
  if (rangeCircle && map) {
    map.removeLayer(rangeCircle);
    rangeCircle = null;
  }
}

export function setUserPosition(lat, lon, recenter = true) {
  if (!map || !isValidLatLng(lat, lon)) return false;
  const latlng = [Number(lat), Number(lon)];

  if (!userMarker) {
    userMarker = L.circleMarker(latlng, {
      radius: 9,
      color: "#ffffff",
      weight: 2,
      fillColor: "#3b82f6",
      fillOpacity: 1,
      bubblingMouseEvents: false,
    })
      .bindPopup("Você está aqui")
      .addTo(map);
  } else {
    userMarker.setLatLng(latlng);
  }

  if (recenter) map.setView(latlng, Math.max(map.getZoom(), 15));
  return true;
}

export function getUserPosition() {
  return userMarker ? userMarker.getLatLng() : null;
}

let stationLayer = null;

function stationStyle(power) {
  if (!power) return { color: "#94a3b8", fillColor: "#94a3b8" };
  if (power >= 50) return { color: "#22c55e", fillColor: "#22c55e" };
  return { color: "#f59e0b", fillColor: "#f59e0b" };
}

export function clearStations() {
  if (stationLayer) stationLayer.clearLayers();
}

export function renderStations(stations, popupHtmlFn) {
  if (!map) return;
  if (!stationLayer) stationLayer = L.layerGroup().addTo(map);
  stationLayer.clearLayers();

  for (const st of Array.isArray(stations) ? stations : []) {
    if (!st || !isValidLatLng(st.lat, st.lon)) continue;
    const html = typeof popupHtmlFn === "function" ? popupHtmlFn(st) : "";
    const style = stationStyle(st.power);
    L.circleMarker([Number(st.lat), Number(st.lon)], {
      radius: 8,
      weight: 2,
      color: "#0f1026",
      fillColor: style.fillColor,
      fillOpacity: 0.95,
      bubblingMouseEvents: false,
    })
      .bindPopup(html || "", { maxWidth: 260 })
      .addTo(stationLayer);
  }
}

let stopLayer = null;

export function clearStops() {
  if (stopLayer) stopLayer.clearLayers();
}

export function renderStops(stops, popupHtmlFn) {
  if (!map) return;
  if (!stopLayer) stopLayer = L.layerGroup().addTo(map);
  stopLayer.clearLayers();

  for (const stop of Array.isArray(stops) ? stops : []) {
    if (!stop || !isValidLatLng(stop.lat, stop.lng)) continue;
    const html = typeof popupHtmlFn === "function" ? popupHtmlFn(stop) : "";
    const icon = L.divIcon({
      className: "stop-icon",
      html: `<span>${escapeHtml(stop.n)}</span>`,
      iconSize: [28, 28],
      iconAnchor: [14, 14],
    });

    L.marker([Number(stop.lat), Number(stop.lng)], { icon })
      .bindPopup(html || "", { maxWidth: 260 })
      .addTo(stopLayer);
  }
}

let alertLayer = null;

export function clearAlerts() {
  if (alertLayer) alertLayer.clearLayers();
}

export function renderAlerts(alerts, popupHtmlFn) {
  if (!map) return;
  if (!alertLayer) alertLayer = L.layerGroup().addTo(map);
  alertLayer.clearLayers();

  for (const alert of Array.isArray(alerts) ? alerts : []) {
    if (!alert || !isValidLatLng(alert.lat, alert.lng)) continue;
    const html = typeof popupHtmlFn === "function" ? popupHtmlFn(alert) : "";
    const t = alert.type;
    const color = ALERT_COLORS[t] || "#94a3b8";

    L.circleMarker([Number(alert.lat), Number(alert.lng)], {
      radius: 9,
      weight: 2,
      color: "#0f1026",
      fillColor: color,
      fillOpacity: 0.95,
      bubblingMouseEvents: false,
    })
      .bindPopup(html || "", { maxWidth: 240 })
      .addTo(alertLayer);
  }
}
