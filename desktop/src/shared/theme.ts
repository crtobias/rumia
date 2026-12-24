export type ThemeName = "oscuro" | "claro" | "negro";
export type Appearance = { theme: ThemeName; accent: string };

export const THEMES: [ThemeName, string][] = [["oscuro", "Oscuro"], ["claro", "Claro"], ["negro", "Negro"]];
export const ACCENTS: [string, string][] = [
  ["#8e7dff", "Violeta"], ["#4f8cff", "Azul"], ["#3fbf8f", "Verde"], ["#e5a13a", "Ámbar"], ["#e86aa6", "Rosa"],
];

const STORAGE_KEY = "rumia.appearance";
const CHANGE_EVENT = "rumia:theme";
const DEFAULT_APPEARANCE: Appearance = { theme: "oscuro", accent: ACCENTS[0][0] };

export type Palette = {
  bg: string; text: string; textStrong: string; text2: string; muted: string; accent: string; accentText: string;
  cubeWall: string; cubeEdge: string; cubeGrid: string; graphLink: string; graphSimilar: string; graphContains: string;
};

let palette: Palette | null = null;

export function loadAppearance(): Appearance {
  try {
    return { ...DEFAULT_APPEARANCE, ...JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") };
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

function paint(appearance: Appearance) {
  document.documentElement.dataset.theme = appearance.theme;
  document.documentElement.style.setProperty("--accent", appearance.accent);
  palette = null;
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function applyAppearance(appearance: Appearance) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(appearance));
  paint(appearance);
}

export function startTheme() {
  paint(loadAppearance());
  window.addEventListener("storage", (event) => {
    if (event.key === STORAGE_KEY) paint(loadAppearance());
  });
  window.addEventListener("focus", () => {
    const appearance = loadAppearance();
    if (document.documentElement.dataset.theme !== appearance.theme || document.documentElement.style.getPropertyValue("--accent") !== appearance.accent) paint(appearance);
  });
}

export function onThemeChange(listener: () => void) {
  window.addEventListener(CHANGE_EVENT, listener);
}

function cssVar(style: CSSStyleDeclaration, name: string): string {
  return style.getPropertyValue(name).trim();
}

function resolvedColor(value: string): string {
  const probe = document.createElement("span");
  probe.style.color = value;
  document.body.append(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  return color;
}

export function colors(): Palette {
  if (palette) return palette;
  const style = getComputedStyle(document.documentElement);
  const read = (name: string) => resolvedColor(cssVar(style, name));
  palette = {
    bg: read("--bg"), text: read("--text"), textStrong: read("--text-strong"), text2: read("--text-2"), muted: read("--muted"),
    accent: read("--accent"), accentText: read("--accent-text"),
    cubeWall: read("--cube-wall"), cubeEdge: read("--cube-edge"), cubeGrid: read("--cube-grid"),
    graphLink: read("--graph-link"), graphSimilar: read("--graph-similar"), graphContains: read("--graph-contains"),
  };
  return palette;
}
