import { getCurrentWindow } from "@tauri-apps/api/window";
import { api, type RagEvent } from "../shared/api";
import { broadcast, isTauri } from "../shared/bridge";
import { escapeHtml } from "../shared/dom";
import { icon } from "../shared/icons";
import { setState, state, type View } from "../shared/store";
import { findWidget } from "./index";
import { mountWidget, widgetIcon } from "./mount-widget";
import { forgetOnClose } from "./popout";

const PIN_KEY = "rumia.pinned";
const MAX_EVENTS = 60;

function pinnedIds(): string[] {
  try {
    return JSON.parse(localStorage.getItem(PIN_KEY) ?? "[]");
  } catch {
    return [];
  }
}

async function setPinned(id: string, pinned: boolean) {
  localStorage.setItem(PIN_KEY, JSON.stringify(pinned ? [...pinnedIds().filter((item) => item !== id), id] : pinnedIds().filter((item) => item !== id)));
  if (isTauri()) await getCurrentWindow().setAlwaysOnTop(pinned).catch(() => undefined);
}

async function followEvents() {
  const recent = await api.events().catch(() => [] as RagEvent[]);
  setState({ events: recent, connected: recent.length > 0 });
  const stream = api.eventStream(recent.at(-1)?.id ?? 0);
  stream.onopen = () => setState({ connected: true });
  stream.onerror = () => setState({ connected: false });
  stream.onmessage = (message) => {
    const event = JSON.parse(message.data) as RagEvent;
    if (!state.events.some((item) => item.id === event.id)) setState({ events: [...state.events, event].slice(-MAX_EVENTS) });
  };
}

export function mountWidgetWindow(root: HTMLElement, id: string) {
  document.body.classList.add("widget-window", navigator.userAgent.includes("Mac") ? "is-mac" : "is-other");
  const definition = findWidget(id);
  if (!definition) {
    root.innerHTML = `<p class="agenda-empty">No existe el widget “${escapeHtml(id)}”.</p>`;
    return;
  }
  document.title = `${definition.title} · Rumia`;
  root.className = "widget-window-root";
  root.innerHTML = `
    <header class="widget-window-head" data-tauri-drag-region>
      ${widgetIcon(definition)}<h1 data-tauri-drag-region>${escapeHtml(definition.title)}</h1><span class="grow" data-tauri-drag-region></span>
      <button class="icon-btn small" data-action="pin" aria-pressed="false" aria-label="Siempre arriba" title="Siempre arriba">${icon("pin")}</button>
    </header>
    <div class="widget-body"></div>`;
  const pin = root.querySelector<HTMLButtonElement>('[data-action="pin"]')!;
  const syncPin = (pinned: boolean) => { pin.setAttribute("aria-pressed", String(pinned)); pin.classList.toggle("is-active", pinned); };
  const startPinned = pinnedIds().includes(id);
  syncPin(startPinned);
  if (startPinned) setPinned(id, true);
  pin.addEventListener("click", () => {
    const pinned = pin.getAttribute("aria-pressed") !== "true";
    syncPin(pinned);
    setPinned(id, pinned);
  });
  forgetOnClose(id);
  followEvents();
  mountWidget(definition, root.querySelector<HTMLElement>(".widget-body")!, {
    popout: true,
    openDocument: (documentId) => broadcast({ type: "open-document", documentId }),
    openView: (view: View) => broadcast({ type: "open-view", view }),
  });
}
