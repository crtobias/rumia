import type { View } from "../shared/store";

export type WidgetContext = {
  popout: boolean;
  openDocument: (documentId: number) => void;
  openView: (view: View) => void;
};

export type WidgetDefinition = {
  id: string;
  title: string;
  description: string;
  icon?: string;
  span?: 1 | 2;
  window?: { width: number; height: number };
  mount: (host: HTMLElement, context: WidgetContext) => void | (() => void);
};

const definitions = new Map<string, WidgetDefinition>();

export function registerWidget(definition: WidgetDefinition) {
  definitions.set(definition.id, definition);
}

export function findWidget(id: string): WidgetDefinition | undefined {
  return definitions.get(id);
}

export function allWidgets(): WidgetDefinition[] {
  return [...definitions.values()];
}

declare global {
  interface Window { rumia?: { registerWidget: typeof registerWidget } }
}

window.rumia = { registerWidget };
