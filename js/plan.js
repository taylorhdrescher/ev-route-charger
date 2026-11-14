import { stopCostBRL, energyForDistance } from "./utils.js";
import { legDistances } from "./geo.js";

export function pendingStops(results, traveledKm = 0) {
  const km = Number(traveledKm) || 0;
  return (results || [])
    .filter((stop) => stop && Number(stop.atKm) > km && (Number(stop.chargeMin) || 0) > 0)
    .sort((a, b) => Number(a.atKm) - Number(b.atKm));
}

export function nextStop(results, traveledKm = 0) {
  return pendingStops(results, traveledKm)[0] || null;
}

export function stopEtaSeconds(stop, { traveledKm = 0, totalKm = 0, totalTime = 0 } = {}) {
  const total = Number(totalKm);
  const time = Number(totalTime);
  const atKm = Number(stop && stop.atKm);
  if (!stop || !Number.isFinite(atKm) || !(total > 0) || !(time >= 0)) return null;
  const remainingKm = Math.max(0, atKm - (Number(traveledKm) || 0));
  return time * (remainingKm / total);
}

export function planStats(
  results,
  { totalKm = 0, pricePerKwh = 0, kwh, autonomy } = {}
) {
  const stops = (results || []).filter(Boolean);
  const withStation = stops.filter((stop) => stop.station);
  const price = Number(pricePerKwh) || 0;

  const detourKm = withStation.reduce(
    (acc, stop) => acc + (!stop.onRoute ? Number(stop.detourKm) || 0 : 0),
    0
  );
  const chargeMin = stops.reduce((acc, stop) => acc + (Number(stop.chargeMin) || 0), 0);
  const chargeKwh = stops.reduce((acc, stop) => acc + (Number(stop.energyKwh) || 0), 0);
  const chargeCost = stops.reduce((acc, stop) => acc + stopCostBRL(stop, price), 0);
  const energyKwh = energyForDistance(kwh, autonomy, totalKm);
  const energyCost = energyKwh * price;
  const chargeStops = stops.filter((stop) => stop.station && (Number(stop.chargeMin) || 0) > 0);
  const legs = legDistances(totalKm, chargeStops.map((stop) => stop.atKm));
  const maxLegKm = legs.length ? Math.max(...legs) : Number(totalKm) || 0;

  return {
    total: stops.length,
    withStation: withStation.length,
    missing: stops.length - withStation.length,
    onRoute: withStation.filter((stop) => stop.onRoute).length,
    detourKm,
    chargeMin,
    chargeKwh,
    chargeCost,
    energyKwh,
    energyCost,
    totalEnergyKwh: energyKwh + chargeKwh,
    totalCost: energyCost + chargeCost,
    maxLegKm,
  };
}

export function planWarnings({
  maxLegKm = 0,
  usefulRangeKm = 0,
  arrivalPct = null,
  arrivePct = 0,
  missing = 0,
  detourKm = 0,
  maxDetourKm = 0,
  stops = 0,
} = {}) {
  const warnings = [];

  if (Number(maxLegKm) > Number(usefulRangeKm) + 0.5) {
    warnings.push(
      `maior trecho ${Math.round(Number(maxLegKm))} km > alcance ${Math.round(Number(usefulRangeKm))} km`
    );
  }

  if (arrivalPct != null && Number.isFinite(Number(arrivalPct)) && Number(arrivalPct) < Number(arrivePct)) {
    warnings.push(
      `bateria na chegada ${Math.round(Number(arrivalPct))}% abaixo do mínimo ${Math.round(Number(arrivePct))}%`
    );
  }

  if (Number(missing) > 0) {
    warnings.push(`${Math.round(Number(missing))} parada(s) sem posto`);
  }

  if (Number(maxDetourKm) > 0 && Number(detourKm) > Number(maxDetourKm)) {
    warnings.push(
      `desvio total ${Number(detourKm).toFixed(1)} km acima do limite ${Math.round(Number(maxDetourKm))} km`
    );
  }

  if (!Number(stops)) warnings.push("nenhuma parada planejada");

  return warnings;
}

export function planStatusText(stats, warnings = []) {
  if (!stats || !stats.total) return warnings.length ? warnings.join(" · ") : "Nenhuma parada planejada.";
  const base =
    stats.missing > 0
      ? `${stats.total} parada(s) planejada(s) · ${stats.missing} sem posto`
      : `${stats.total} parada(s) planejada(s) · +${stats.chargeMin} min de recarga`;
  return warnings.length ? `${base} · ${warnings.join(" · ")}` : base;
}
