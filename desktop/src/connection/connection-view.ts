import { api } from "../shared/api";
import { MCP_URL } from "../shared/mcp-url";
import { copyText, escapeHtml, toast } from "../shared/dom";
import { setState, state, subscribe } from "../shared/store";
import { renderMarkdown } from "../note/markdown";
import { refreshSetup } from "../setup/setup-dialog";
import { folderPrompt, mcpAgents } from "./agents";
import { applyLabel, currentMode, isAvailable, MODE_CHOICES, MODE_TEXTS, type Mode } from "./modes";
import { pickFolder } from "./pick-folder";

function copyRow({ label, text }: { label: string; text: string }) {
  return `<div class="copy-block"><span class="row"><span>${escapeHtml(label)}</span><button class="pill-btn" data-copy="${escapeHtml(text)}">Copiar</button></span><pre>${escapeHtml(text)}</pre></div>`;
}

export function mountConnectionView(host: HTMLElement) {
  host.innerHTML = `
    <div class="connection">
      <header><h1>Conexión</h1><p>Tu agente puede usar Rumia de dos formas: por la carpeta o por MCP. Las dos ven lo mismo.</p></header>
      <section data-part="folder"></section>
      <section data-part="mcp"></section>
      <section data-part="modes"></section>
      <section data-part="guide"></section>
    </div>`;
  const part = (name: string) => host.querySelector<HTMLElement>(`[data-part="${name}"]`)!;
  let chosen: Mode | null = null;

  function renderFolder() {
    const { vault } = state;
    part("folder").hidden = !vault?.managed;
    if (!vault?.managed) return;
    part("folder").innerHTML = `
      <h2>Por carpeta</h2>
      <p>Es una carpeta común: abrila con Obsidian, el editor o el agente que quieras. Rumia ve los cambios sola.</p>
      <code class="folder-path">${escapeHtml(vault.path)}</code>
      ${vault.available ? "" : `<p class="setup-warning">No encuentro esta carpeta. Si está en un disco externo, conectalo.</p>`}
      <div class="actions">
        <button class="pill-btn primary" data-copy="${escapeHtml(folderPrompt(vault.path, vault.guide))}">Copiar para tu agente</button>
        <button class="pill-btn" data-action="open-folder">Abrir carpeta</button>
        <button class="pill-btn" data-action="change-folder">Usar otra carpeta</button>
      </div>`;
  }

  function renderMcp() {
    part("mcp").innerHTML = `
      <h2>Por MCP</h2>
      <p>Suma la búsqueda por significado y el grafo. Pegá el de tu agente en una terminal y reinicialo. Rumia tiene que estar abierta.</p>
      ${mcpAgents(state.setup?.mcp_url ?? MCP_URL).map(copyRow).join("")}`;
  }

  function modeOption(mode: Mode) {
    const setup = state.setup!;
    const available = isAvailable(mode, setup);
    const { title, detail, minimum } = MODE_TEXTS[mode];
    return `<label class="mode ${available ? "" : "is-unavailable"}">
      <input type="radio" name="mode" value="${mode}" ${mode === (chosen ?? currentMode(setup)) ? "checked" : ""} ${available ? "" : "disabled"}>
      <span class="setup-text"><strong>${escapeHtml(title)}</strong><span>${escapeHtml(detail)}</span>
      <span>${escapeHtml(minimum(setup.hardware.minimums))}${available ? "" : ` Tu compu tiene ${setup.hardware.ram_gb} GB, ${escapeHtml(setup.hardware.accelerator)}.`}</span></span></label>`;
  }

  function renderModes() {
    const { setup } = state;
    part("modes").hidden = !setup?.managed;
    if (!setup?.managed) return;
    const pending = chosen && chosen !== currentMode(setup) ? chosen : null;
    part("modes").innerHTML = `
      <h2>Quién hace el trabajo</h2>
      <fieldset class="modes"><legend class="sr-only">Quién hace el trabajo</legend>${(["mixed", "local", "agent"] as Mode[]).map(modeOption).join("")}</fieldset>
      <div class="actions">
        <button class="pill-btn primary" data-action="apply-mode" ${pending ? "" : "disabled"}>${pending ? escapeHtml(applyLabel(pending, setup)) : "Aplicado"}</button>
        ${setup.installing || setup.error ? `<button class="pill-btn" data-action="progress">Ver descarga</button>` : ""}
      </div>`;
  }

  async function renderGuide() {
    const guide = await api.guide().catch(() => null);
    if (!guide) return;
    const editable = state.map.documents.some((document) => document.name === guide.name);
    part("guide").innerHTML = `
      <h2>Guía para agentes</h2>
      <p>Esto es lo que lee tu agente al conectarse. Está en <code>${escapeHtml(guide.name)}</code> y la podés cambiar.</p>
      <div class="actions"><button class="pill-btn" data-copy="${escapeHtml(guide.text)}">Copiar</button>${editable ? `<button class="pill-btn" data-action="edit-guide" data-name="${escapeHtml(guide.name)}">Abrir y editar</button>` : ""}</div>
      <div class="guide-text md">${renderMarkdown(guide.text)}</div>`;
  }

  async function changeFolder() {
    const path = await pickFolder(state.vault?.path ?? "");
    if (!path || path === state.vault?.path) return;
    try {
      setState({ vault: await api.changeVault(path), openDocument: null });
      toast("Listo. Rumia está leyendo esa carpeta.");
    } catch (error) {
      toast((error as Error).message);
    }
  }

  async function applyMode() {
    if (!chosen) return;
    const setup = await api.chooseSetup(MODE_CHOICES[chosen]).catch(() => null);
    if (!setup) return toast("No se pudo guardar. Probá de nuevo.");
    chosen = null;
    setState({ setup });
    refreshSetup();
    toast("Cambio aplicado.");
  }

  const actions: Record<string, (button: HTMLElement) => void> = {
    "open-folder": () => { api.openVault().catch(() => toast("No se pudo abrir la carpeta")); },
    "change-folder": changeFolder,
    "apply-mode": applyMode,
    progress: () => setState({ setupOpen: true }),
    "edit-guide": (button) => {
      const document = state.map.documents.find((item) => item.name === button.dataset.name);
      if (document) setState({ openDocument: document.id, view: "note" });
    },
  };

  host.addEventListener("click", async (event) => {
    const button = (event.target as HTMLElement).closest<HTMLElement>("button");
    if (button?.dataset.copy) copyText(button.dataset.copy);
    if (button?.dataset.action) actions[button.dataset.action]?.(button);
  });
  host.addEventListener("change", (event) => {
    const input = event.target as HTMLInputElement;
    if (input.name !== "mode") return;
    chosen = input.value as Mode;
    renderModes();
  });

  async function refreshVault() {
    const vault = await api.vault().catch(() => null);
    if (vault) setState({ vault });
  }

  subscribe((current, previous) => {
    if (current.connected && !previous.connected) refreshVault();
    if (current.vault !== previous.vault) renderFolder();
    if (current.setup !== previous.setup) renderModes();
    if (current.setup?.mcp_url !== previous.setup?.mcp_url) renderMcp();
    if (current.view === "connection" && (previous.view !== "connection" || current.vault !== previous.vault)) {
      if (previous.view !== "connection") refreshVault();
      renderGuide();
    }
  });
  renderMcp();
}
