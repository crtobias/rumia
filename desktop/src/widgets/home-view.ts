import { escapeHtml, h } from "../shared/dom";
import { icon } from "../shared/icons";
import { setState } from "../shared/store";
import { greeting, longDate } from "./dates";
import { allWidgets, findWidget, type WidgetContext } from "./index";
import { mountWidget, widgetIcon } from "./mount-widget";
import { popOut } from "./popout";

const LAYOUT_KEY = "rumia.widgets";
const DEFAULT_LAYOUT = ["hoy", "calendario", "diario", "pomodoro", "claude", "anio"];

function loadLayout(): string[] {
  try {
    const stored = JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? "null");
    return Array.isArray(stored) ? stored : DEFAULT_LAYOUT;
  } catch {
    return DEFAULT_LAYOUT;
  }
}

function saveLayout(layout: string[]) {
  localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout));
}

export function mountHomeView(host: HTMLElement) {
  host.innerHTML = `
    <div class="home">
      <header class="home-head">
        <div><h1 class="home-title"></h1><p class="home-sub"></p></div>
        <div class="home-actions">
          <button class="pill-btn" data-action="add" aria-haspopup="true" aria-expanded="false">${icon("plus")} Agregar widget <span class="beta-tag">beta</span></button>
          <div class="widget-picker" role="menu" hidden></div>
        </div>
      </header>
      <div class="widget-grid"></div>
    </div>`;
  const grid = host.querySelector<HTMLElement>(".widget-grid")!;
  const picker = host.querySelector<HTMLElement>(".widget-picker")!;
  const addButton = host.querySelector<HTMLButtonElement>('[data-action="add"]')!;
  const context: WidgetContext = {
    popout: false,
    openDocument: (documentId) => setState({ view: "note", openDocument: documentId }),
    openView: (view) => setState({ view }),
  };
  let layout = loadLayout().filter((id) => findWidget(id));
  let cleanups: (() => void)[] = [];
  let dragged: string | null = null;

  function renderHeader() {
    host.querySelector(".home-title")!.textContent = greeting();
    const date = longDate(new Date());
    host.querySelector(".home-sub")!.textContent = date[0].toUpperCase() + date.slice(1);
  }

  function renderGrid() {
    cleanups.forEach((cleanup) => cleanup());
    cleanups = [];
    grid.innerHTML = "";
    if (!layout.length) {
      grid.innerHTML = `<p class="agenda-empty home-empty">No hay widgets. Tocá “Agregar widget”.</p>`;
      return;
    }
    layout.forEach((id) => {
      const definition = findWidget(id)!;
      const card = h("article", `widget-card${definition.span === 2 ? " span-2" : ""}`);
      card.dataset.id = id;
      card.innerHTML = `
        <header class="widget-head" draggable="true" title="Arrastrá para mover">
          ${widgetIcon(definition)}<h2>${escapeHtml(definition.title)}</h2><span class="grow"></span>
          <button class="icon-btn small" data-action="popout" aria-label="Sacar ${escapeHtml(definition.title)} al escritorio" title="Sacar al escritorio">${icon("popout")}</button>
          <button class="icon-btn small" data-action="remove" aria-label="Quitar ${escapeHtml(definition.title)}" title="Quitar">${icon("close")}</button>
        </header>
        <div class="widget-body"></div>`;
      grid.append(card);
      cleanups.push(mountWidget(definition, card.querySelector<HTMLElement>(".widget-body")!, context));
    });
  }

  function renderPicker() {
    const available = allWidgets().filter((definition) => !layout.includes(definition.id));
    picker.innerHTML = available.length
      ? available.map((definition) => `<button role="menuitem" data-add="${definition.id}">${widgetIcon(definition)}<span><b>${escapeHtml(definition.title)}</b><small>${escapeHtml(definition.description)}</small></span></button>`).join("")
      : `<p class="agenda-empty">Ya tenés todos los widgets.</p>`;
  }

  function setPicker(open: boolean) {
    if (open) renderPicker();
    picker.hidden = !open;
    addButton.setAttribute("aria-expanded", String(open));
  }

  function update(next: string[]) {
    layout = next;
    saveLayout(layout);
    renderGrid();
  }

  addButton.addEventListener("click", (event) => {
    event.stopPropagation();
    setPicker(addButton.getAttribute("aria-expanded") !== "true");
  });
  picker.addEventListener("click", (event) => {
    const id = (event.target as HTMLElement).closest<HTMLElement>("[data-add]")?.dataset.add;
    if (!id) return;
    setPicker(false);
    update([...layout, id]);
  });
  document.addEventListener("click", (event) => { if (addButton.getAttribute("aria-expanded") === "true" && !picker.contains(event.target as Node)) setPicker(false); });
  document.addEventListener("keydown", (event) => { if (event.key === "Escape" && addButton.getAttribute("aria-expanded") === "true") setPicker(false); });

  grid.addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest<HTMLElement>("[data-action]");
    const id = button?.closest<HTMLElement>(".widget-card")?.dataset.id;
    if (!button || !id) return;
    if (button.dataset.action === "remove") update(layout.filter((item) => item !== id));
    if (button.dataset.action === "popout") popOut(findWidget(id)!);
  });
  grid.addEventListener("dragstart", (event) => {
    dragged = (event.target as HTMLElement).closest<HTMLElement>(".widget-card")?.dataset.id ?? null;
    event.dataTransfer?.setData("text/plain", dragged ?? "");
    grid.classList.add("is-dragging");
  });
  grid.addEventListener("dragover", (event) => {
    if (!dragged) return;
    event.preventDefault();
    grid.querySelectorAll(".is-drop-target").forEach((card) => card.classList.remove("is-drop-target"));
    (event.target as HTMLElement).closest(".widget-card")?.classList.add("is-drop-target");
  });
  grid.addEventListener("drop", (event) => {
    event.preventDefault();
    const target = (event.target as HTMLElement).closest<HTMLElement>(".widget-card")?.dataset.id;
    if (dragged && target && target !== dragged) {
      const without = layout.filter((id) => id !== dragged);
      without.splice(without.indexOf(target) + (layout.indexOf(dragged) < layout.indexOf(target) ? 1 : 0), 0, dragged);
      update(without);
    }
  });
  grid.addEventListener("dragend", () => {
    dragged = null;
    grid.classList.remove("is-dragging");
    grid.querySelectorAll(".is-drop-target").forEach((card) => card.classList.remove("is-drop-target"));
  });

  renderHeader();
  renderGrid();
  window.setInterval(renderHeader, 60000);
}
