// Campo com sugestões enquanto digita (padrão "combobox" acessível):
// setas sobem e descem, Enter escolhe, Esc fecha.

import { debounce } from "./utils.js";

export function attachAutocomplete(input, list, { fetchSuggestions, onPick, extraOptions = () => [] }) {
  let items = [];
  let active = -1;
  let controller = null;
  let lastQuery = "";

  const close = () => {
    list.classList.add("hidden");
    list.replaceChildren();
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    items = [];
    active = -1;
  };

  const highlight = (i) => {
    active = i;
    [...list.querySelectorAll(".suggestion")].forEach((li, n) => li.setAttribute("aria-selected", String(n === i)));
    const current = list.querySelector(`#${list.id}-${i}`);
    if (current) {
      input.setAttribute("aria-activedescendant", current.id);
      current.scrollIntoView({ block: "nearest" });
    } else {
      input.removeAttribute("aria-activedescendant");
    }
  };

  const pick = (i) => {
    const item = items[i];
    if (!item) return;
    close();
    onPick(item);
  };

  const render = (list2, note = "") => {
    items = list2;
    list.replaceChildren();
    items.forEach((item, i) => {
      const li = document.createElement("li");
      li.id = `${list.id}-${i}`;
      li.className = `suggestion${item.here ? " suggestion-here" : ""}`;
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", "false");
      const icon = document.createElement("span");
      icon.className = "suggestion-icon";
      icon.textContent = item.here ? "◎" : item.recent ? "↺" : "⌖";
      const title = document.createElement("span");
      title.className = "suggestion-title";
      title.textContent = item.title;
      const sub = document.createElement("span");
      sub.className = "suggestion-sub";
      sub.textContent = item.subtitle || "";
      li.append(icon, title, sub);
      // mousedown (e não click) para escolher antes do campo perder o foco.
      li.addEventListener("mousedown", (e) => {
        e.preventDefault();
        pick(i);
      });
      list.append(li);
    });
    if (note) {
      const li = document.createElement("li");
      li.className = "suggestion-note";
      li.textContent = note;
      list.append(li);
    }
    const open = list.children.length > 0 && document.activeElement === input;
    list.classList.toggle("hidden", !open);
    input.setAttribute("aria-expanded", String(open));
    active = -1;
  };

  const search = debounce(async () => {
    const query = input.value.trim();
    lastQuery = query;
    const extra = extraOptions(query);
    if (query.length < 3) {
      render(extra);
      return;
    }
    if (controller) controller.abort();
    controller = new AbortController();
    try {
      const found = await fetchSuggestions(query, controller.signal);
      if (query !== lastQuery) return;
      render([...extra, ...found], found.length ? "" : "Nenhum lugar encontrado. Tente outro nome.");
    } catch (err) {
      if (err && err.name === "AbortError") return;
      if (query === lastQuery) render(extra, "Sem sugestões agora. Você ainda pode traçar a rota pelo nome.");
    }
  }, 280);

  input.addEventListener("input", search);
  input.addEventListener("focus", search);
  input.addEventListener("blur", () => setTimeout(close, 120));
  input.addEventListener("keydown", (e) => {
    if (list.classList.contains("hidden") || !items.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      highlight((active + 1) % items.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      highlight((active - 1 + items.length) % items.length);
    } else if (e.key === "Enter" && active >= 0) {
      e.preventDefault();
      e.stopImmediatePropagation();
      pick(active);
    } else if (e.key === "Escape") {
      e.stopPropagation();
      close();
    }
  });

  return { close };
}
