import { CHARGE, escapeHtml, formatBRL, stopCostBRL } from "./utils.js";

export function stopPopupHtml(stop) {
  if (!stop || typeof stop !== "object") return "";

  const n = stop.n == null ? "?" : stop.n;
  const atKm = Number(stop.atKm);
  const title = `Parada ${escapeHtml(n)} — km ${Number.isFinite(atKm) ? Math.round(atKm) : "—"}`;
  const s = stop.station;

  if (!s || typeof s !== "object") {
    const radius = Number(stop.radiusKm) > 0 ? Number(stop.radiusKm) : CHARGE.searchRadiusKm;
    const message = stop.filtersActive
      ? `Nenhum posto compatível com os filtros num raio de ${radius} km.`
      : `Nenhum posto encontrado num raio de ${radius} km.`;
    return `
      <div class="station-popup">
        <div class="station-popup-title">${title}</div>
        <div>${message}</div>
      </div>`;
  }

  const connectors = Array.isArray(s.connectors) ? s.connectors : [];
  const power = Number(s.power) || 0;
  const rows = [`<div><strong>${escapeHtml(s.name || "Posto sem nome")}</strong></div>`];
  if (power) rows.push(`<div><strong>Potência:</strong> ${power} kW</div>`);
  if (connectors.length) {
    rows.push(
      `<div><strong>Conectores:</strong> ${escapeHtml(connectors.join(", "))}</div>`
    );
  }

  const detour = Number(s.detourKm ?? stop.detourKm);
  rows.push(
    stop.onRoute
      ? `<div><strong>Desvio:</strong> na rota</div>`
      : `<div><strong>Desvio aprox.:</strong> ${Number.isFinite(detour) ? `${detour.toFixed(1)} km` : "—"}</div>`
  );

  const chargeMin = Number(stop.chargeMin);
  rows.push(
    `<div><strong>Recarga estimada:</strong> ~${Number.isFinite(chargeMin) ? Math.max(0, Math.round(chargeMin)) : "—"} min</div>`
  );

  if (Number(stop.energyKwh) > 0) {
    rows.push(
      stop.free
        ? `<div><strong>Custo estimado:</strong> Grátis</div>`
        : `<div><strong>Custo estimado:</strong> ~${formatBRL(stopCostBRL(stop, stop.pricePerKwh))}</div>`
    );
  }

  return `
    <div class="station-popup">
      <div class="station-popup-title">${title}</div>
      ${rows.join("")}
    </div>`;
}
