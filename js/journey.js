// Perfil da bateria ao longo da viagem: em cada quilômetro, quanto de
// carga sobra. Serve para desenhar o gráfico e a linha do tempo.
//
// Regra simples (a mesma do resto do app): a bateria cai em linha reta,
// 100% a cada "autonomia" km. Em cada parada, recarrega até departPct.

import { clamp, toFiniteNumber } from "./utils.js";

export function batteryProfile({
  totalKm,
  startPct = 80,
  departPct = 80,
  autonomyKm,
  stopsKm = [],
} = {}) {
  const total = Math.max(0, toFiniteNumber(totalKm, 0));
  const range = toFiniteNumber(autonomyKm, 0) > 0 ? toFiniteNumber(autonomyKm, 0) : 1;
  const start = clamp(toFiniteNumber(startPct, 80), 0, 100);
  const depart = clamp(toFiniteNumber(departPct, 80), 0, 100);
  if (total <= 0) return { points: [], lowestPct: start, arrivalPct: start, emptyAtKm: null };

  const stops = [...new Set((stopsKm || []).map(Number))]
    .filter((km) => Number.isFinite(km) && km > 0 && km < total)
    .sort((a, b) => a - b);

  const points = [{ km: 0, pct: start, kind: "start" }];
  let pct = start;
  let fromKm = 0;
  let lowestPct = start;
  let emptyAtKm = null;

  // Arredonda para 0,1% e evita "24,999999%" de conta com ponto flutuante.
  const round = (n) => Math.round(n * 10) / 10;

  const drive = (toKm) => {
    const raw = pct - ((toKm - fromKm) / range) * 100;
    if (raw < 0) {
      // A bateria zera antes de chegar: marca o ponto exato no perfil.
      const zeroKm = round(fromKm + (pct / 100) * range);
      if (pct > 0) points.push({ km: zeroKm, pct: 0, kind: "empty" });
      if (emptyAtKm === null) emptyAtKm = zeroKm;
    }
    pct = Math.max(0, round(raw));
    lowestPct = Math.min(lowestPct, pct);
    fromKm = toKm;
  };

  stops.forEach((km, i) => {
    drive(km);
    points.push({ km, pct, kind: "arrive", stop: i + 1 });
    pct = Math.max(pct, depart);
    points.push({ km, pct, kind: "depart", stop: i + 1 });
  });

  drive(total);
  points.push({ km: total, pct, kind: "end" });

  return { points, lowestPct, arrivalPct: pct, emptyAtKm };
}

// Carga (em %) em qualquer ponto da viagem, interpolando o perfil.
export function pctAtKm(points, km) {
  if (!Array.isArray(points) || !points.length) return null;
  const x = toFiniteNumber(km, 0);
  if (x <= points[0].km) return points[0].pct;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (x <= b.km && b.km > a.km) {
      return a.pct + ((x - a.km) / (b.km - a.km)) * (b.pct - a.pct);
    }
  }
  return points[points.length - 1].pct;
}
