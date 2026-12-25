export type GraphForces = { center: number; repel: number; link: number; distance: number };

const STORAGE_KEY = "rumia.graphForces";
export const DEFAULT_FORCES: GraphForces = { center: 0.04, repel: 14, link: 0.5, distance: 180 };
export const FORCE_SLIDERS: { key: keyof GraphForces; label: string; min: number; max: number; step: number }[] = [
  { key: "center", label: "Fuerza al centro", min: 0, max: 0.3, step: 0.01 },
  { key: "repel", label: "Repulsión", min: 0, max: 30, step: 0.5 },
  { key: "link", label: "Fuerza de los links", min: 0, max: 1, step: 0.05 },
  { key: "distance", label: "Distancia de los links", min: 20, max: 500, step: 10 },
];

const listeners = new Set<(forces: GraphForces) => void>();

export function loadForces(): GraphForces {
  try {
    return { ...DEFAULT_FORCES, ...JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") };
  } catch {
    return { ...DEFAULT_FORCES };
  }
}

export function saveForces(forces: GraphForces) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(forces));
  listeners.forEach((listener) => listener(forces));
}

export function onForcesChange(listener: (forces: GraphForces) => void) {
  listeners.add(listener);
  window.addEventListener("storage", (event) => {
    if (event.key === STORAGE_KEY) listener(loadForces());
  });
}
