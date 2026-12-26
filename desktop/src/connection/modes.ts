import type { Minimums, SetupStatus } from "../shared/api";
import { megabytes } from "../setup/format";

export type Mode = "local" | "mixed" | "agent";

export const MODE_CHOICES: Record<Mode, { semantic: boolean; vision: boolean }> = {
  local: { semantic: true, vision: true },
  mixed: { semantic: true, vision: false },
  agent: { semantic: false, vision: false },
};

type ModeText = { title: string; detail: string; minimum: (minimums: Minimums) => string };

export const MODE_TEXTS: Record<Mode, ModeText> = {
  mixed: {
    title: "Mixto (recomendado)",
    detail: "Tu compu busca por significado. Las imágenes las mira y describe tu agente.",
    minimum: ({ embeddings_ram_gb }) => `Mínimo: ${embeddings_ram_gb} GB de RAM, sin placa de video.`,
  },
  local: {
    title: "Todo con modelos locales",
    detail: "Tu compu busca por significado y también lee las imágenes. No gasta tokens en eso.",
    minimum: ({ vision_ram_gb, vision_video_memory_gb, vision_ram_without_graphics_gb }) =>
      `Mínimo: ${vision_ram_gb} GB de RAM con Apple Silicon o una NVIDIA de ${vision_video_memory_gb} GB. Sin placa, ${vision_ram_without_graphics_gb} GB.`,
  },
  agent: {
    title: "Solo tu agente (Claude, Codex, Gemini…)",
    detail: "Ningún modelo corre en tu compu. Se busca por palabras y por el grafo de links. Sin mapa 3D para lo nuevo.",
    minimum: () => "Anda en cualquier compu.",
  },
};

export function currentMode(setup: SetupStatus): Mode | null {
  if (!setup.completed) return null;
  if (!setup.semantic) return "agent";
  return setup.vision ? "local" : "mixed";
}

export function isAvailable(mode: Mode, setup: SetupStatus): boolean {
  if (mode === "local") return setup.hardware.enough_for_vision;
  return mode === "agent" || setup.hardware.enough_for_embeddings;
}

export function pendingDownload(mode: Mode, setup: SetupStatus): number {
  const { semantic, vision } = MODE_CHOICES[mode];
  const { embeddings, vision: reader } = setup.models;
  return (semantic && setup.ollama.state === "missing" ? setup.ollama.download_mb ?? 0 : 0)
    + (semantic && !embeddings.installed ? embeddings.download_mb ?? 0 : 0)
    + (vision && !reader.installed ? reader.download_mb ?? 0 : 0);
}

export function applyLabel(mode: Mode, setup: SetupStatus): string {
  const missing = pendingDownload(mode, setup);
  return missing ? `Aplicar y descargar ${megabytes(missing)}` : "Aplicar";
}
