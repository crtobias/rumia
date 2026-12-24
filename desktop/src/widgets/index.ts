import.meta.glob("./builtin/*.ts", { eager: true });
import.meta.glob("./plugins/*.ts", { eager: true });

export { allWidgets, findWidget, registerWidget, type WidgetContext, type WidgetDefinition } from "./registry";
