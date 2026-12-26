import { api } from "../shared/api";
import { escapeHtml, h } from "../shared/dom";
import { serverStatus } from "./server-status";

const POLL_MS = 400;
const REASSURE_AFTER_MS = 25000;

const pause = (milliseconds: number) => new Promise((resolve) => window.setTimeout(resolve, milliseconds));

function answers(): Promise<boolean> {
  return api.mapVersion().then(() => true, () => false);
}

function createScreen() {
  const screen = h("div", "boot-screen", `<img src="/logo.svg" width="72" height="72" alt=""><strong>Abriendo Rumia…</strong><span class="boot-detail"></span>`);
  screen.setAttribute("role", "status");
  return screen;
}

function showFailure(screen: HTMLElement, log: string) {
  screen.querySelector("strong")!.textContent = "Rumia no pudo arrancar";
  screen.querySelector(".boot-detail")!.innerHTML = `Cerrala y volvé a abrirla. Si sigue igual, copiá este detalle y reportalo.<pre>${escapeHtml(log || "Sin detalle")}</pre>`;
}

function waitingMessage(firstTime: boolean, startedAt: number) {
  if (performance.now() - startedAt > REASSURE_AFTER_MS) return "Está tardando más de lo normal, ya casi.";
  return firstTime ? "Preparando todo por primera vez. Son unos segundos." : "";
}

export async function waitForServer(): Promise<void> {
  const startedAt = performance.now();
  let status = await serverStatus();
  if (status.state === "external") return;
  const screen = createScreen();
  document.body.append(screen);
  let firstTime = false;
  while (!(await answers())) {
    status = await serverStatus();
    if (status.state === "failed") {
      showFailure(screen, status.detail ?? "");
      return new Promise(() => undefined);
    }
    firstTime ||= status.state === "unpacking";
    screen.querySelector(".boot-detail")!.textContent = waitingMessage(firstTime, startedAt);
    await pause(POLL_MS);
  }
  screen.remove();
}
