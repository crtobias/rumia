import { escapeHtml } from "../shared/dom";
import { icon } from "../shared/icons";
import type { WidgetContext, WidgetDefinition } from "./registry";

export function mountWidget(definition: WidgetDefinition, host: HTMLElement, context: WidgetContext): () => void {
  try {
    const cleanup = definition.mount(host, context);
    return typeof cleanup === "function" ? cleanup : () => undefined;
  } catch (error) {
    host.innerHTML = `<p class="agenda-empty">El widget falló: ${escapeHtml(error instanceof Error ? error.message : error)}</p>`;
    return () => undefined;
  }
}

export function widgetIcon(definition: WidgetDefinition): string {
  return `<span class="widget-icon">${icon(definition.icon ?? "home")}</span>`;
}
