// Gráfico da bateria ao longo da viagem, em SVG puro (sem biblioteca).
// Eixo X: quilômetros. Eixo Y: carga em %. Mostra as paradas de recarga,
// a linha de reserva e onde a bateria acabaria se faltar parada.

import { pctAtKm } from "./journey.js";

const NS = "http://www.w3.org/2000/svg";

function el(name, attrs = {}, text = null) {
  const node = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  if (text != null) node.textContent = text;
  return node;
}

export function drawBatteryChart(container, profile, { reservePct = 10 } = {}) {
  if (!container) return;
  container.replaceChildren();
  const points = profile && Array.isArray(profile.points) ? profile.points : [];
  if (points.length < 2) return;

  const W = Math.max(240, container.clientWidth || 340);
  const H = Math.max(110, container.clientHeight || 150);
  const pad = { l: 30, r: 10, t: 14, b: 20 };
  const totalKm = points[points.length - 1].km || 1;
  const x = (km) => pad.l + (km / totalKm) * (W - pad.l - pad.r);
  const y = (pct) => pad.t + (1 - pct / 100) * (H - pad.t - pad.b);

  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" });
  const defs = el("defs");
  const area = el("linearGradient", { id: "bateria-area", x1: 0, y1: 0, x2: 0, y2: 1 });
  area.append(
    el("stop", { offset: "0%", "stop-color": "#34d399", "stop-opacity": 0.35 }),
    el("stop", { offset: "100%", "stop-color": "#22d3ee", "stop-opacity": 0 })
  );
  const stroke = el("linearGradient", { id: "bateria-traco", x1: 0, y1: 0, x2: 1, y2: 0 });
  stroke.append(el("stop", { offset: "0%", "stop-color": "#34d399" }), el("stop", { offset: "100%", "stop-color": "#22d3ee" }));
  defs.append(area, stroke);
  svg.append(defs);

  for (const pct of [0, 50, 100]) {
    svg.append(el("line", { class: "chart-grid", x1: pad.l, x2: W - pad.r, y1: y(pct), y2: y(pct) }));
    svg.append(el("text", { class: "chart-axis", x: pad.l - 6, y: y(pct) + 3, "text-anchor": "end" }, `${pct}%`));
  }
  for (const km of [0, totalKm / 2, totalKm]) {
    const anchor = km === 0 ? "start" : km === totalKm ? "end" : "middle";
    svg.append(el("text", { class: "chart-axis", x: x(km), y: H - 4, "text-anchor": anchor }, `${Math.round(km)} km`));
  }

  // Linha de reserva: abaixo dela o app considera arriscado.
  svg.append(el("line", { class: "chart-reserve", x1: pad.l, x2: W - pad.r, y1: y(reservePct), y2: y(reservePct) }));
  svg.append(el("text", { class: "chart-reserve-label", x: W - pad.r, y: y(reservePct) - 4, "text-anchor": "end" }, "reserva"));

  const d = points.map((p, i) => `${i ? "L" : "M"}${x(p.km).toFixed(1)},${y(p.pct).toFixed(1)}`).join(" ");
  svg.append(el("path", { class: "chart-area", d: `${d} L${x(totalKm)},${y(0)} L${x(0)},${y(0)} Z` }));
  const line = el("path", { class: "chart-line", d });
  svg.append(line);

  for (const p of points) {
    if (p.kind === "arrive") {
      svg.append(el("circle", { class: "chart-stop", cx: x(p.km), cy: y(p.pct), r: 5 }));
      svg.append(el("text", { class: "chart-stop-label", x: x(p.km), y: y(p.pct) + 16, "text-anchor": "middle" }, String(p.stop)));
    } else if (p.kind === "empty") {
      svg.append(el("circle", { class: "chart-empty", cx: x(p.km), cy: y(0), r: 5 }));
    } else if (p.kind === "end") {
      svg.append(el("circle", { class: "chart-end", cx: x(p.km), cy: y(p.pct), r: 4.5 }));
    }
  }

  // Passar o dedo/mouse mostra a carga naquele quilômetro.
  const cursor = el("line", { class: "chart-cursor", y1: pad.t, y2: H - pad.b, visibility: "hidden" });
  svg.append(cursor);
  container.append(svg);
  const len = line.getTotalLength ? line.getTotalLength() : 1000;
  line.style.setProperty("--len", String(Math.ceil(len)));

  const tip = document.createElement("div");
  tip.className = "chart-tip";
  tip.hidden = true;
  container.append(tip);

  const move = (e) => {
    const rect = container.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const km = Math.min(totalKm, Math.max(0, ((px - pad.l) / (W - pad.l - pad.r)) * totalKm));
    const pct = pctAtKm(points, km);
    cursor.setAttribute("x1", x(km));
    cursor.setAttribute("x2", x(km));
    cursor.setAttribute("visibility", "visible");
    tip.hidden = false;
    tip.textContent = `km ${Math.round(km)} · ${Math.round(pct)}%`;
    tip.style.left = `${(x(km) / W) * 100}%`;
    tip.style.top = `${(y(pct) / H) * 100}%`;
  };
  const leave = () => {
    cursor.setAttribute("visibility", "hidden");
    tip.hidden = true;
  };
  container.onpointermove = move;
  container.onpointerdown = move;
  container.onpointerleave = leave;
}
