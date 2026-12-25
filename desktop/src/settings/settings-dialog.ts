import { api, API_URL, API_URL_STORAGE_KEY, DEFAULT_API_URL, type ModelInfo, type Models, type Recall, type SearchHit } from "../shared/api";
import { shortName } from "../shared/colors";
import { escapeHtml, h, toast } from "../shared/dom";
import { setState, state, subscribe } from "../shared/store";
import { ACCENTS, applyAppearance, loadAppearance, THEMES } from "../shared/theme";

const SAVE_DELAY_MS = 350;
const DEFAULT_MAX_DISTANCE = 0.5;

export async function loadRecall() {
  const recall = await api.recall().catch(() => null);
  if (recall && JSON.stringify(recall) !== JSON.stringify(state.recall)) setState({ recall });
}

export const MCP_URL = mcpUrlFor(API_URL);

function mcpUrlFor(apiUrl: string) {
  const url = new URL(apiUrl);
  url.port = "8001";
  url.pathname = "/mcp";
  return url.toString();
}

function claudeCodeCommand() {
  return `claude mcp add -s user -t http rumia ${MCP_URL}`;
}

function mcpJson() {
  return JSON.stringify({ mcpServers: { rumia: { type: "http", url: MCP_URL } } }, null, 2);
}

const MODEL_ROLES: Record<string, string> = { embeddings: "Embeddings (búsqueda)", vision: "Visión (imágenes)" };

function modelStatus(info: ModelInfo) {
  if (info.installed === null) return `<span class="model-state off">Ollama no responde</span>`;
  if (info.installed) return `<span class="model-state ok">Instalado</span>`;
  return `<span class="model-state off">Falta</span>`;
}

function modelRow(info: ModelInfo) {
  const missing = info.installed === false ? `<button class="pill-btn" data-copy="ollama pull ${escapeHtml(info.model)}">Copiar instalación</button>` : "";
  return `<li><span class="model-role">${MODEL_ROLES[info.role] ?? info.role}</span><code>${escapeHtml(info.model)}</code>${modelStatus(info)}${missing}</li>`;
}

function renderModels(list: HTMLElement, models: Models | null) {
  list.innerHTML = models ? [models.embeddings, models.vision].map(modelRow).join("") : `<li class="empty-row">No se pudo leer la API.</li>`;
}

function copyBlock(label: string, text: string) {
  return `<div class="copy-block"><span class="row"><span>${escapeHtml(label)}</span><button class="pill-btn" data-copy="${escapeHtml(text)}">Copiar</button></span><pre>${escapeHtml(text)}</pre></div>`;
}

export function mountSettingsDialog() {
  const dialog = h("dialog", "settings");
  dialog.setAttribute("aria-labelledby", "settings-title");
  dialog.innerHTML = `
    <form method="dialog" class="settings-body">
      <header><h2 id="settings-title">Ajustes</h2><button class="icon-btn small" value="close" aria-label="Cerrar">✕</button></header>
      <section>
        <h3>Apariencia</h3>
        <div class="theme-picker" role="radiogroup" aria-label="Tema">
          ${THEMES.map(([value, label]) => `<label class="theme-option theme-${value}"><input type="radio" name="theme" value="${value}"><span class="theme-swatch"><i></i><i></i><i></i></span><span>${label}</span></label>`).join("")}
        </div>
        <div class="accent-picker" role="radiogroup" aria-label="Color de acento">
          ${ACCENTS.map(([value, label]) => `<label class="accent-option" title="${label}"><input type="radio" name="accent" value="${value}" aria-label="${label}"><span style="background:${value}"></span></label>`).join("")}
        </div>
      </section>
      <section>
        <h3>Recall</h3>
        <p class="hint">Cuántos chunks devuelve cada búsqueda, la tuya y la de tu agente. Más chunks = más contexto, pero también más ruido.</p>
        <label class="field">
          <span class="row"><span>Chunks por búsqueda (top-K)</span><output data-out="top_k"></output></span>
          <input type="range" min="1" name="top_k">
        </label>
        <label class="check"><input type="checkbox" name="use_distance"> Descartar los que estén lejos</label>
        <label class="field" data-distance>
          <span class="row"><span>Distancia máxima (0 = idéntico, 1 = nada que ver)</span><output data-out="max_distance"></output></span>
          <input type="range" min="0.1" max="1" step="0.01" name="max_distance">
        </label>
        <label class="check"><input type="checkbox" name="override_agent"> Usar este top-K aunque el agente pida otro número</label>
      </section>
      <section>
        <h3>Probar el recall</h3>
        <div class="try"><input type="search" name="query" placeholder="Escribí una pregunta y Enter…" aria-label="Pregunta de prueba"></div>
        <ol class="try-results" aria-live="polite"></ol>
      </section>
      <section>
        <h3>Modelos locales</h3>
        <p class="hint">Todo corre en tu compu con Ollama. Rumia no tiene un agente propio: busca con embeddings y el que razona y responde es tu agente (Claude u otro) por MCP.</p>
        <ul class="model-list" aria-live="polite"><li class="empty-row">Revisando Ollama…</li></ul>
        <p class="hint">Se cambian con <code>EMBED_MODEL</code> y <code>VISION_MODEL</code> en el <code>.env</code> del backend. Si cambiás el de embeddings hay que reindexar todo.</p>
      </section>
      <section>
        <h3>Conectar tu agente (MCP)</h3>
        <p class="hint">Rumia le da a Claude sus herramientas: buscar chunks, leer y editar notas, y la agenda. Pegá esto en una terminal y reiniciá Claude Code. Después pedile <em>"buscá en rumia…"</em> y miralo en <strong>En vivo</strong>.</p>
        ${copyBlock("Claude Code", claudeCodeCommand())}
        ${copyBlock("Claude Desktop, Cursor u otro cliente", mcpJson())}
      </section>
      <section>
        <h3>Conexión</h3>
        <label class="field"><span>URL de la API</span><input type="url" name="api_url" spellcheck="false"></label>
        <p class="hint">Se aplica al recargar. Por defecto ${escapeHtml(DEFAULT_API_URL)}.</p>
      </section>
    </form>`;
  document.body.append(dialog);
  const form = dialog.querySelector("form")!;
  const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
  const results = dialog.querySelector<HTMLOListElement>(".try-results")!;
  let saveTimer = 0;

  function fillAppearance() {
    const appearance = loadAppearance();
    form.querySelectorAll<HTMLInputElement>('input[name="theme"]').forEach((input) => { input.checked = input.value === appearance.theme; });
    form.querySelectorAll<HTMLInputElement>('input[name="accent"]').forEach((input) => { input.checked = input.value === appearance.accent; });
  }

  form.addEventListener("change", (event) => {
    const input = event.target as HTMLInputElement;
    if (input.name !== "theme" && input.name !== "accent") return;
    applyAppearance({ ...loadAppearance(), [input.name]: input.value });
  });
  fillAppearance();

  function fill(recall: Recall) {
    field("top_k").max = String(recall.max_top_k);
    field("top_k").value = String(recall.top_k);
    field("use_distance").checked = recall.max_distance !== null;
    field("max_distance").value = String(recall.max_distance ?? DEFAULT_MAX_DISTANCE);
    field("override_agent").checked = recall.override_agent;
    field("api_url").value = API_URL;
    renderOutputs();
  }

  function renderOutputs() {
    dialog.querySelector('[data-out="top_k"]')!.textContent = field("top_k").value;
    dialog.querySelector('[data-out="max_distance"]')!.textContent = Number(field("max_distance").value).toFixed(2);
    dialog.querySelector<HTMLElement>("[data-distance]")!.hidden = !field("use_distance").checked;
  }

  function readForm(): Partial<Recall> {
    return {
      top_k: Number(field("top_k").value),
      max_distance: field("use_distance").checked ? Number(field("max_distance").value) : null,
      override_agent: field("override_agent").checked,
    };
  }

  function scheduleSave() {
    renderOutputs();
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(async () => {
      const saved = await api.saveRecall(readForm()).catch(() => null);
      if (!saved) return toast("No se pudo guardar el recall");
      setState({ recall: saved });
      if (field("query").value.trim()) runTry();
    }, SAVE_DELAY_MS);
  }

  function renderTry(hits: SearchHit[]) {
    results.innerHTML = hits.length
      ? hits.map((hit, index) => `
        <li><span class="rank">#${index + 1}</span><span class="name" title="${escapeHtml(hit.document)}">${escapeHtml(shortName(hit.document))}</span>
        <span class="bar"><span style="width:${Math.max(4, (1 - Number(hit.distance)) * 100)}%"></span></span><span class="meta">${hit.distance}</span></li>`).join("")
      : `<li class="empty-row">Ningún chunk pasó el filtro.</li>`;
  }

  async function runTry() {
    const query = field("query").value.trim();
    if (!query) return;
    results.innerHTML = `<li class="empty-row">Buscando…</li>`;
    renderTry(await api.search(query).catch(() => []));
  }

  form.addEventListener("input", (event) => {
    const name = (event.target as HTMLInputElement).name;
    if (["top_k", "use_distance", "max_distance", "override_agent"].includes(name)) scheduleSave();
  });
  field("query").addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    runTry();
  });
  field("api_url").addEventListener("change", () => {
    const value = field("api_url").value.trim();
    value && value !== DEFAULT_API_URL ? localStorage.setItem(API_URL_STORAGE_KEY, value) : localStorage.removeItem(API_URL_STORAGE_KEY);
    toast("Recargá la app para usar la nueva URL");
  });
  dialog.addEventListener("click", async (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-copy]");
    if (!button) return;
    event.preventDefault();
    const copied = await navigator.clipboard.writeText(button.dataset.copy!).then(() => true, () => false);
    toast(copied ? "Copiado" : "No se pudo copiar");
  });
  dialog.addEventListener("close", () => setState({ settingsOpen: false }));

  subscribe((current, previous) => {
    if (current.settingsOpen && !previous.settingsOpen) {
      if (current.recall) fill(current.recall);
      api.models().catch(() => null).then((models) => renderModels(dialog.querySelector(".model-list")!, models));
      dialog.showModal();
    }
    if (!current.settingsOpen && dialog.open) dialog.close();
  });
  if (state.recall) fill(state.recall);
}
