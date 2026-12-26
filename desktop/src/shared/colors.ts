const PALETTE = ["#e6c15a", "#8e7dff", "#5fc9a8", "#6aa8ff", "#f08fb7", "#c8d36a", "#4fc1d9", "#d9a06a"];

export const LIVE_COLOR = "#ff7a59";

const OTHER_FILES = /\.(zip|gz|tar|7z|rar|dmg|exe|msi|mp4|mov|mkv|webm|mp3|wav|ogg|m4a|flac|ttf|otf|woff2?|docx|xlsx|pptx|glb|fbx|blend|psd|ico|icns)$/i;

export function documentKind(name: string, mime = ""): string {
  const extension = name.toLowerCase().split(".").pop() ?? "";
  if (extension === "pdf" || mime === "application/pdf") return "pdf";
  if (["png", "jpg", "jpeg", "webp", "gif"].includes(extension) || mime.startsWith("image/")) return "imagen";
  if (["md", "markdown"].includes(extension)) return "markdown";
  if (OTHER_FILES.test(name)) return "archivo";
  return "texto";
}

export function colorForDocument(documentId: number): string {
  return PALETTE[(documentId - 1 + PALETTE.length) % PALETTE.length];
}

export function shortName(path: string): string {
  return path.split("/").pop() ?? path;
}
