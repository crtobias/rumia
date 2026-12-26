import { isTauri } from "../shared/bridge";

export async function pickFolder(current: string): Promise<string | null> {
  if (!isTauri()) return window.prompt("Ruta completa de la carpeta", current);
  const { open } = await import("@tauri-apps/plugin-dialog");
  return open({ directory: true, defaultPath: current, title: "Elegí la carpeta de Rumia" });
}
