import L from "leaflet";
import "./leaflet-global.js";
import "leaflet-routing-machine";
import "leaflet-routing-machine/dist/leaflet-routing-machine.css";
import { getMap } from "./map.js";
import { escapeHtml, isValidLatLng } from "./utils.js";

export { geocode } from "./geocode.js";
export { pointAtKm, planStops, viaPointsFromStops, reprojectStops, legDistances } from "./geo.js";
export { stopPopupHtml } from "./routeInfo.js";

let control = null;
let destMarker = null;
let originMarker = null;

export function clearRoute() {
  const map = getMap();
  if (control && map) {
    map.removeControl(control);
    control = null;
  }
  if (destMarker && map) {
    map.removeLayer(destMarker);
    destMarker = null;
  }
  if (originMarker && map) {
    map.removeLayer(originMarker);
    originMarker = null;
  }
}

export function traceRoute(origin, destination, { onFound, onError, via = [] } = {}) {
  clearRoute();

  const map = getMap();
  const fail = typeof onError === "function" ? onError : null;
  if (
    !map ||
    !origin ||
    !destination ||
    !isValidLatLng(origin.lat, origin.lng) ||
    !isValidLatLng(destination.lat, destination.lng)
  ) {
    if (fail) fail(new Error("Origem ou destino inválido."));
    return null;
  }

  const validVia = (Array.isArray(via) ? via : []).filter(
    (p) => p && isValidLatLng(p.lat, p.lng)
  );
  const waypoints = [
    L.latLng(origin.lat, origin.lng),
    ...validVia.map((p) => L.latLng(p.lat, p.lng)),
    L.latLng(destination.lat, destination.lng),
  ];
  destMarker = L.circleMarker([destination.lat, destination.lng], {
    radius: 9,
    color: "#0f1026",
    weight: 2,
    fillColor: "#22c55e",
    fillOpacity: 1,
  })
    .bindPopup(`<strong>Destino</strong><br>${escapeHtml(destination.label || "Destino")}`)
    .addTo(map);

  originMarker = L.circleMarker([origin.lat, origin.lng], {
    radius: 9,
    color: "#0f1026",
    weight: 2,
    fillColor: "#3b82f6",
    fillOpacity: 1,
  })
    .bindPopup("<strong>Origem</strong>")
    .addTo(map);

  control = L.Routing.control({
    waypoints,
    position: "topright",
    collapsible: true,
    routeWhileDragging: false,
    addWaypoints: false,
    draggableWaypoints: false,
    // Quem enquadra a rota é o app (descontando o espaço do painel).
    fitSelectedRoutes: false,
    showAlternatives: false,
    autoRoute: true,
    geocoder: null,
    createMarker: () => null,
    router: L.Routing.osrmv1({ suppressDemoServerWarning: true, language: "pt-BR" }),
    lineOptions: {
      styles: [
        { color: "#04221a", weight: 11, opacity: 0.35 },
        { color: "#34d399", weight: 6, opacity: 0.95 },
      ],
      extendToWaypoints: true,
      missingRouteTolerance: 10,
    },
  }).addTo(map);

  // As instruções curva a curva começam recolhidas para não cobrir o mapa;
  // o ícone no canto abre a lista.
  control.hide();

  control.on("routesfound", (e) => {
    const route = e && Array.isArray(e.routes) ? e.routes[0] : null;
    const summary = route && route.summary;
    if (
      !route ||
      !Array.isArray(route.coordinates) ||
      route.coordinates.length < 2 ||
      !summary ||
      !Number.isFinite(Number(summary.totalDistance)) ||
      !Number.isFinite(Number(summary.totalTime))
    ) {
      if (fail) fail(new Error("Rota recebida em formato inválido."));
      return;
    }
    if (typeof onFound === "function") onFound(route);
  });

  control.on("routingerror", (e) => {
    if (fail) fail((e && e.error) || new Error("Não foi possível calcular a rota."));
  });

  return control;
}

