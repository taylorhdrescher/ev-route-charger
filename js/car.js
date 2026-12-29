import { clamp, toFiniteNumber } from "./utils.js";
import { readJson, writeJson } from "./storage.js";

const CARS = [
  { id: "onix-ev", name: "Chevrolet Onix EV", autonomy: 300, kwh: 45, battery: 80 },
  { id: "fiat-500e", name: "Fiat 500e", autonomy: 320, kwh: 42, battery: 80 },
  { id: "volta-e", name: "Renault Kwid E-Tech", autonomy: 260, kwh: 27, battery: 80 },
  { id: "bolta-ev", name: "Volkswagen ID.4", autonomy: 480, kwh: 77, battery: 80 },
  { id: "model-3", name: "Tesla Model 3", autonomy: 510, kwh: 75, battery: 80 },
  { id: "custom", name: "Outro / personalizado", autonomy: 300, kwh: 50, battery: 80 },
];

const STORAGE_KEY = "evrc.prefs";
const VALID_CAR_IDS = new Set(CARS.map((c) => c.id));
const VALID_CONNECTORS = new Set(["", "ccs", "chademo", "type2", "tesla", "ac"]);
const VALID_SORTS = new Set(["distance", "power", "name", "free"]);

export const DEFAULT_PREFS = {
  carId: CARS[0].id,
  battery: CARS[0].battery,
  customAutonomy: 300,
  customKwh: 50,
  pricePerKwh: 1.2,
  maxChargeKw: 0,
  voiceAlerts: false,
  beepAlerts: false,
  simSpeed: 1,
  followTrip: false,
  arrivePct: 10,
  departPct: 80,
  stationMinPower: 0,
  stationConnector: "",
  stationSort: "distance",
  stationOnRoute: false,
  stationFreeOnly: false,
  station24h: false,
  alertRadiusKm: 2,
  showRange: false,
};

export function sanitizePrefs(raw) {
  const input = raw && typeof raw === "object" ? raw : {};
  const carId = VALID_CAR_IDS.has(input.carId) ? input.carId : DEFAULT_PREFS.carId;
  const arrivePct = clamp(input.arrivePct ?? DEFAULT_PREFS.arrivePct, 0, 45);
  const departPct = clamp(input.departPct ?? DEFAULT_PREFS.departPct, arrivePct + 5, 100);

  return {
    carId,
    battery: clamp(input.battery ?? DEFAULT_PREFS.battery, 5, 100),
    customAutonomy: clamp(input.customAutonomy ?? DEFAULT_PREFS.customAutonomy, 50, 1200),
    customKwh: clamp(input.customKwh ?? DEFAULT_PREFS.customKwh, 10, 200),
    pricePerKwh: clamp(input.pricePerKwh ?? DEFAULT_PREFS.pricePerKwh, 0, 10),
    maxChargeKw: clamp(input.maxChargeKw ?? DEFAULT_PREFS.maxChargeKw, 0, 350),
    voiceAlerts: Boolean(input.voiceAlerts),
    beepAlerts: Boolean(input.beepAlerts),
    simSpeed: clamp(input.simSpeed ?? DEFAULT_PREFS.simSpeed, 1, 4),
    followTrip: Boolean(input.followTrip),
    arrivePct,
    departPct,
    stationMinPower: clamp(input.stationMinPower ?? DEFAULT_PREFS.stationMinPower, 0, 350),
    stationConnector: VALID_CONNECTORS.has(input.stationConnector)
      ? input.stationConnector
      : DEFAULT_PREFS.stationConnector,
    stationSort: VALID_SORTS.has(input.stationSort) ? input.stationSort : DEFAULT_PREFS.stationSort,
    stationOnRoute: Boolean(input.stationOnRoute),
    stationFreeOnly: Boolean(input.stationFreeOnly),
    station24h: Boolean(input.station24h),
    alertRadiusKm: clamp(input.alertRadiusKm ?? DEFAULT_PREFS.alertRadiusKm, 1, 10),
    showRange: Boolean(input.showRange),
  };
}

export function getCars() {
  return CARS.map((car) => ({ ...car }));
}

export function getPrefs() {
  const parsed = readJson(STORAGE_KEY, null);
  if (parsed && typeof parsed === "object") return sanitizePrefs(parsed);
  return { ...DEFAULT_PREFS };
}

export function savePrefs(prefs) {
  return writeJson(STORAGE_KEY, sanitizePrefs(prefs));
}

export function getChargePrefs(prefs) {
  const arrivePct = clamp(toFiniteNumber(prefs && prefs.arrivePct, 0), 0, 45);
  const departPct = clamp(toFiniteNumber(prefs && prefs.departPct, 80), arrivePct + 5, 100);
  return { arrivePct, departPct };
}

export function getCar(prefs) {
  const input = prefs && typeof prefs === "object" ? prefs : DEFAULT_PREFS;
  const car = CARS.find((c) => c.id === input.carId) || CARS[0];
  if (car.id === "custom") {
    return {
      ...car,
      autonomy: clamp(input.customAutonomy ?? car.autonomy, 50, 1200),
      kwh: clamp(input.customKwh ?? car.kwh, 10, 200),
    };
  }
  return { ...car };
}

// Quanto dá para rodar antes de chegar na reserva (carga mínima ao chegar
// no posto). É esse número que decide onde parar: planejar com o alcance
// total faria o carro chegar ao posto com 0%.
export function getPlanningRange(prefs) {
  const input = prefs && typeof prefs === "object" ? prefs : DEFAULT_PREFS;
  const car = getCar(input);
  const battery = clamp(input.battery ?? car.battery, 0, 100);
  const { arrivePct } = getChargePrefs(input);
  return Math.round((car.autonomy * Math.max(0, battery - arrivePct)) / 100);
}

export function getUsefulRange(prefs) {
  const input = prefs && typeof prefs === "object" ? prefs : DEFAULT_PREFS;
  const car = getCar(input);
  const battery = clamp(input.battery ?? car.battery, 0, 100);
  return Math.round((car.autonomy * battery) / 100);
}
