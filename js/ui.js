// Abas do painel e a "gaveta" do celular (bottom sheet).
//
// No celular o painel tem três alturas: "peek" (só origem e destino),
// "half" (metade da tela) e "full". Dá para arrastar pela alça ou tocar
// nela para alternar.

const MOBILE = window.matchMedia("(max-width: 899px)");

let panel = null;
let handle = null;
let state = "peek";
let onResize = () => {};

export function isMobileLayout() {
  return MOBILE.matches;
}

function peekHeight() {
  const planner = panel.querySelector(".planner");
  const tabs = panel.querySelector(".tabs");
  return Math.round(handle.offsetHeight + planner.offsetHeight + (tabs ? tabs.offsetHeight : 0));
}

function heightFor(name) {
  const vh = window.innerHeight;
  if (name === "full") return vh - 64;
  if (name === "half") return Math.max(peekHeight() + 120, Math.round(vh * 0.56));
  return peekHeight();
}

function applyHeight(px) {
  panel.style.setProperty("--sheet-height", `${px}px`);
  document.documentElement.style.setProperty("--sheet-height", `${px}px`);
}

export function setSheet(name) {
  if (!panel) return;
  state = name;
  panel.dataset.sheet = name;
  handle.setAttribute("aria-expanded", String(name !== "peek"));
  handle.setAttribute("aria-label", name === "full" ? "Recolher o painel" : "Expandir o painel");
  if (isMobileLayout()) applyHeight(heightFor(name));
  onResize();
}

function snapTo(px) {
  const options = ["peek", "half", "full"].map((name) => ({ name, h: heightFor(name) }));
  options.sort((a, b) => Math.abs(a.h - px) - Math.abs(b.h - px));
  setSheet(options[0].name);
}

function initSheet() {
  let startY = 0;
  let startH = 0;
  let moved = false;

  handle.addEventListener("pointerdown", (e) => {
    if (!isMobileLayout()) return;
    startY = e.clientY;
    startH = panel.getBoundingClientRect().height;
    moved = false;
    handle.setPointerCapture(e.pointerId);
    panel.classList.add("arrastando");
  });

  handle.addEventListener("pointermove", (e) => {
    if (!panel.classList.contains("arrastando")) return;
    const dy = startY - e.clientY;
    if (Math.abs(dy) > 4) moved = true;
    const h = Math.min(window.innerHeight - 64, Math.max(peekHeight() * 0.6, startH + dy));
    applyHeight(h);
  });

  const end = () => {
    if (!panel.classList.contains("arrastando")) return;
    panel.classList.remove("arrastando");
    if (moved) snapTo(panel.getBoundingClientRect().height);
  };
  handle.addEventListener("pointerup", end);
  handle.addEventListener("pointercancel", end);

  // Toque simples (ou Enter no teclado) alterna entre as alturas.
  handle.addEventListener("click", () => {
    if (moved) {
      moved = false;
      return;
    }
    setSheet(state === "peek" ? "half" : state === "half" ? "full" : "peek");
  });

  const refit = () => {
    if (isMobileLayout()) applyHeight(heightFor(state));
    else document.documentElement.style.removeProperty("--sheet-height");
  };
  window.addEventListener("resize", refit);
  MOBILE.addEventListener("change", refit);
  // A altura do "peek" muda quando aparecem chips ou mensagens no planejador.
  new ResizeObserver(() => state === "peek" && refit()).observe(panel.querySelector(".planner"));
  refit();
}

function initTabs() {
  const tabs = [...panel.querySelectorAll('[role="tab"]')];
  const select = (tab, focus = false) => {
    for (const t of tabs) {
      const active = t === tab;
      t.setAttribute("aria-selected", String(active));
      t.tabIndex = active ? 0 : -1;
      document.getElementById(t.getAttribute("aria-controls")).hidden = !active;
    }
    if (focus) tab.focus();
    panel.querySelector(".tab-panels").scrollTop = 0;
    if (isMobileLayout() && state === "peek") setSheet("half");
  };

  tabs.forEach((tab, i) => {
    tab.addEventListener("click", () => select(tab));
    tab.addEventListener("keydown", (e) => {
      const dir = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!dir) return;
      e.preventDefault();
      select(tabs[(i + dir + tabs.length) % tabs.length], true);
    });
  });

  return select;
}

let selectTab = () => {};

// Mostra um elemento que pode estar numa aba escondida (atalhos, links
// do manifesto, foco por teclado).
export function reveal(el) {
  if (!el || !panel) return;
  const tabPanel = el.closest('[role="tabpanel"]');
  if (tabPanel && tabPanel.hidden) {
    const tab = panel.querySelector(`[aria-controls="${tabPanel.id}"]`);
    if (tab) selectTab(tab);
  }
  if (isMobileLayout() && state === "peek" && tabPanel) setSheet("half");
}

export function showTab(id) {
  const tab = document.getElementById(id);
  if (tab) selectTab(tab);
}

export function initUi({ onLayoutChange } = {}) {
  panel = document.getElementById("painel");
  handle = document.getElementById("sheet-handle");
  if (!panel || !handle) return;
  if (typeof onLayoutChange === "function") onResize = onLayoutChange;
  selectTab = initTabs();
  initSheet();

  // No celular, ao digitar origem/destino a gaveta sobe para a lista de
  // sugestões caber na tela.
  for (const input of panel.querySelectorAll(".planner input")) {
    input.addEventListener("focus", () => isMobileLayout() && state !== "full" && setSheet("full"));
  }

  // Se algo dentro de uma aba escondida recebe foco, a aba abre.
  panel.addEventListener("focusin", (e) => reveal(e.target));
}

// Espaço que o painel ocupa por cima do mapa, para centralizar a rota
// na parte visível.
export function mapPadding() {
  if (!panel) return { topLeft: [24, 24], bottomRight: [24, 24] };
  const rect = panel.getBoundingClientRect();
  if (isMobileLayout()) {
    return { topLeft: [24, 80], bottomRight: [70, Math.round(rect.height) + 24] };
  }
  return { topLeft: [Math.round(rect.right) + 24, 80], bottomRight: [70, 24] };
}
