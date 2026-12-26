export function h<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", html = ""): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (html) element.innerHTML = html;
  return element;
}

export function escapeHtml(text: unknown): string {
  return String(text ?? "").replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

export function toast(message: string) {
  let element = document.querySelector<HTMLDivElement>(".toast");
  if (!element) {
    element = h("div", "toast");
    element.setAttribute("role", "status");
    document.body.append(element);
  }
  element.textContent = message;
  element.classList.add("is-visible");
  window.clearTimeout(Number(element.dataset.timer));
  element.dataset.timer = String(window.setTimeout(() => element!.classList.remove("is-visible"), 2400));
}

export async function copyText(text: string) {
  const copied = await navigator.clipboard.writeText(text).then(() => true, () => false);
  toast(copied ? "Copiado" : "No se pudo copiar");
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function plainText(markdown: string): string {
  return markdown
    .replace(/^#{1,6} /gm, "")
    .replace(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g, (_, target: string, alias?: string) => alias ?? target)
    .replace(/\*\*/g, "")
    .replace(/`([^`]+)`/g, "$1");
}
