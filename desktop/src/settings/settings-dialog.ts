import { api, API_URL, API_URL_STORAGE_KEY, DEFAULT_API_URL, type Recall, type SearchHit } from "../shared/api";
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
  dialog.addEventListener("close", () => setState({ settingsOpen: false }));

  subscribe((current, previous) => {
    if (current.settingsOpen && !previous.settingsOpen) {
      if (current.recall) fill(current.recall);
      dialog.showModal();
    }
    if (!current.settingsOpen && dialog.open) dialog.close();
  });
  if (state.recall) fill(state.recall);
}
