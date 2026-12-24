import { getCurrentWindow } from "@tauri-apps/api/window";
import { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import { isTauri } from "../shared/bridge";
import { findWidget, type WidgetDefinition } from "./registry";

const OPEN_KEY = "rumia.popouts";
const DEFAULT_SIZE = { width: 320, height: 380 };

function openIds(): string[] {
  try {
    return JSON.parse(localStorage.getItem(OPEN_KEY) ?? "[]");
  } catch {
    return [];
  }
}

function remember(id: string, open: boolean) {
  const ids = openIds().filter((item) => item !== id);
  localStorage.setItem(OPEN_KEY, JSON.stringify(open ? [...ids, id] : ids));
}

export async function popOut(definition: WidgetDefinition) {
  const size = definition.window ?? DEFAULT_SIZE;
  const path = `index.html?widget=${encodeURIComponent(definition.id)}`;
  if (!isTauri()) {
    window.open(`/${path}`, `rumia-${definition.id}`, `popup,width=${size.width},height=${size.height}`);
    return;
  }
  const label = `widget-${definition.id}`;
  const existing = await WebviewWindow.getByLabel(label);
  if (existing) {
    await existing.setFocus();
    return;
  }
  remember(definition.id, true);
  new WebviewWindow(label, {
    url: path,
    title: definition.title,
    width: size.width,
    height: size.height,
    minWidth: 220,
    minHeight: 160,
    resizable: true,
    titleBarStyle: "overlay",
    hiddenTitle: true,
    skipTaskbar: true,
  });
}

export function reopenPopouts() {
  if (!isTauri()) return;
  openIds().forEach((id) => {
    const definition = findWidget(id);
    if (definition) popOut(definition);
    else remember(id, false);
  });
}

export function forgetOnClose(id: string) {
  if (!isTauri()) return;
  getCurrentWindow().onCloseRequested(() => remember(id, false));
}
