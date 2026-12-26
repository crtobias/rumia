import { api, type Minimums, type ModelSetup, type SetupStatus, type SetupStep } from "../shared/api";
import { escapeHtml, h, toast } from "../shared/dom";
import { setState, state, subscribe } from "../shared/store";
import { megabytes, percent, stepDetail } from "./format";

const POLL_WHILE_INSTALLING_MS = 1000;
const POLL_IDLE_MS = 20000;

let timer = 0;

export async function refreshSetup() {
  window.clearTimeout(timer);
  const setup = await api.setup().catch(() => null);
  if (setup) setState({ setup });
  timer = window.setTimeout(refreshSetup, setup?.managed && setup.installing ? POLL_WHILE_INSTALLING_MS : POLL_IDLE_MS);
}

function ollamaRow(setup: SetupStatus) {
  const { state: ollamaState, version, outdated, download_mb } = setup.ollama;
  if (ollamaState !== "missing") return requirement("Motor de modelos (Ollama)", `Ya lo tenés · versión ${version}`, "Listo", true);
  const reason = outdated ? `Tenés la ${outdated}, que quedó vieja. Rumia baja una nueva aparte, sin tocar la tuya.` : "No está en esta compu. Rumia lo baja y lo maneja sola.";
  return requirement("Motor de modelos (Ollama)", reason, megabytes(download_mb), false);
}

function folderRow() {
  const { vault } = state;
  if (!vault?.managed) return "";
  return `<li><span class="setup-text"><strong>Tu carpeta</strong><span>${escapeHtml(vault.path)}</span></span><button class="pill-btn" data-action="folder">Cambiar</button></li>`;
}

function requirement(title: string, detail: string, tag: string, ready: boolean) {
  return `<li><span class="setup-text"><strong>${escapeHtml(title)}</strong><span>${escapeHtml(detail)}</span></span><span class="setup-tag ${ready ? "ok" : ""}">${escapeHtml(tag)}</span></li>`;
}

function modelTag(model: ModelSetup) {
  return model.installed ? "Listo" : megabytes(model.download_mb);
}

function missingMegabytes(setup: SetupStatus, vision: boolean) {
  const models = [setup.models.embeddings, ...(vision ? [setup.models.vision] : [])];
  const ollama = setup.ollama.state === "missing" ? setup.ollama.download_mb ?? 0 : 0;
  return models.reduce((total, model) => total + (model.installed ? 0 : model.download_mb ?? 0), ollama);
}

function hardwareLine({ system, ram_gb, accelerator, free_disk_gb }: SetupStatus["hardware"]) {
  return `${system} · ${ram_gb} GB de RAM · ${accelerator} · ${free_disk_gb} GB libres`;
}

function embeddingsMinimum({ embeddings_ram_gb }: Minimums) {
  return `Mínimo: ${embeddings_ram_gb} GB de RAM. No hace falta placa de video.`;
}

function visionMinimum({ vision_ram_gb, vision_ram_without_graphics_gb, vision_video_memory_gb }: Minimums) {
  return `Mínimo: ${vision_ram_gb} GB de RAM con Apple Silicon o una NVIDIA de ${vision_video_memory_gb} GB. Sin placa, ${vision_ram_without_graphics_gb} GB.`;
}

function choiceView(setup: SetupStatus, vision: boolean) {
  const missing = missingMegabytes(setup, vision);
  const { enough_for_embeddings, enough_for_vision, ram_gb, minimums } = setup.hardware;
  return `
    <header><h2 id="setup-title">${setup.completed ? "Modelos de tu compu" : "Rumia ya está lista"}</h2>
      <p>${setup.completed ? "Elegí qué corre en esta compu." : "Ya podés escribir, importar y buscar por palabras. Con esto además busca por significado, aunque uses otras palabras."}</p></header>
    <p class="setup-hardware">${escapeHtml(hardwareLine(setup.hardware))}</p>
    ${enough_for_embeddings ? "" : `<p class="setup-warning">Con ${ram_gb} GB de RAM la búsqueda por significado puede andar lenta. Te conviene usarla sin modelos.</p>`}
    <ul class="setup-list">
      ${folderRow()}
      ${requirement("Notas, grafo de links y búsqueda por palabras", "Anda en cualquier compu, sin modelos ni placa de video.", "Listo", true)}
      ${ollamaRow(setup)}
      ${requirement("Búsqueda por significado", `Modelo ${setup.models.embeddings.model}. Arma el mapa 3D y el parecido entre notas. ${embeddingsMinimum(minimums)}`, modelTag(setup.models.embeddings), setup.models.embeddings.installed)}
      <li class="${enough_for_vision ? "" : "is-unavailable"}"><label class="setup-text"><strong><input type="checkbox" name="vision" ${vision && enough_for_vision ? "checked" : ""} ${enough_for_vision ? "" : "disabled"}> Leer imágenes en tu compu (opcional)</strong>
        <span>${enough_for_vision ? `Modelo ${escapeHtml(setup.models.vision.model)}, elegido para tu compu. ` : ""}Sin esto, las describe tu agente. ${escapeHtml(visionMinimum(minimums))}</span></label>
        <span class="setup-tag ${setup.models.vision.installed ? "ok" : ""}">${enough_for_vision ? escapeHtml(modelTag(setup.models.vision)) : "No alcanza"}</span></li>
    </ul>
    <footer>
      <button class="pill-btn" data-action="plain">Usar sin modelos</button>
      <button class="pill-btn primary" data-action="install">${missing ? `Descargar todo (${megabytes(missing)})` : "Activar"}</button>
    </footer>`;
}

function stepRow(step: SetupStep) {
  const width = step.state === "done" ? 100 : percent(step);
  return `<li class="setup-step is-${step.state}"><span class="row"><strong>${escapeHtml(step.label)}</strong><span>${escapeHtml(stepDetail(step))}</span></span>
    <span class="bar"><span style="width:${width}%"></span></span></li>`;
}

function progressView(setup: SetupStatus) {
  const title = setup.error ? "Quedó a medias" : setup.installing ? "Descargando…" : "Todo listo";
  const hint = setup.error ?? (setup.installing ? "Podés cerrar esto y usar Rumia: sigue bajando sola." : "Tus notas se están sumando al mapa.");
  return `
    <header><h2 id="setup-title">${title}</h2><p class="${setup.error ? "setup-warning" : ""}">${escapeHtml(hint)}</p></header>
    <ul class="setup-list">${setup.steps.map(stepRow).join("")}</ul>
    <footer>
      ${setup.installing || setup.error ? `<button class="pill-btn" data-action="plain">Usar sin modelos</button>` : ""}
      ${setup.error ? `<button class="pill-btn primary" data-action="install">Reintentar</button>` : `<button class="pill-btn primary" data-action="close">${setup.installing ? "Seguir usando Rumia" : "Empezar"}</button>`}
    </footer>`;
}

export function mountSetupDialog() {
  const dialog = h("dialog", "setup-dialog");
  dialog.setAttribute("aria-labelledby", "setup-title");
  document.body.append(dialog);
  let vision = false;
  let following = false;

  function render() {
    const { setup } = state;
    if (!setup?.managed || !dialog.open) return;
    dialog.innerHTML = following ? progressView(setup) : choiceView(setup, vision);
  }

  function open() {
    const { setup } = state;
    if (!setup?.managed || dialog.open) return;
    vision = setup.vision;
    following = setup.installing || setup.error !== null;
    dialog.showModal();
    render();
  }

  async function choose(semantic: boolean) {
    const setup = await api.chooseSetup({ semantic, vision: semantic && vision }).catch(() => null);
    if (!setup) return toast("No se pudo guardar. Probá de nuevo.");
    following = semantic;
    setState({ setup });
    refreshSetup();
    if (semantic) return render();
    dialog.close();
    toast("Listo: Rumia busca por palabras. Lo cambiás en Ajustes.");
  }

  dialog.addEventListener("change", (event) => {
    const input = event.target as HTMLInputElement;
    if (input.name !== "vision") return;
    vision = input.checked;
    render();
  });
  dialog.addEventListener("click", (event) => {
    const action = (event.target as HTMLElement).closest<HTMLElement>("[data-action]")?.dataset.action;
    if (action === "install") choose(true);
    if (action === "plain") choose(false);
    if (action === "close") dialog.close();
    if (action === "folder") {
      dialog.close();
      setState({ view: "connection" });
    }
  });
  dialog.addEventListener("close", () => setState({ setupOpen: false }));

  subscribe((current, previous) => {
    if (current.connected && !previous.connected) refreshSetup();
    if (current.setup !== previous.setup) {
      const firstLook = previous.setup === null && current.setup?.managed && !current.setup.completed;
      if (firstLook) setState({ setupOpen: true });
      render();
    }
    if (current.vault !== previous.vault) render();
    if (current.setupOpen && !previous.setupOpen) open();
  });
}

export function setupPill(setup: SetupStatus | null): string {
  if (!setup?.managed) return "";
  if (setup.error) return `<button class="recall-pill" data-action="setup">modelos: quedó a medias</button>`;
  if (!setup.completed) return `<button class="recall-pill" data-action="setup">activar búsqueda por significado</button>`;
  const step = setup.steps.find((item) => item.state === "working");
  if (!setup.installing || !step) return "";
  return `<button class="recall-pill" data-action="setup">bajando ${escapeHtml(step.label.toLowerCase())}${step.total ? ` · ${percent(step)}%` : ""}</button>`;
}
