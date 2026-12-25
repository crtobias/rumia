import { colorForDocument, shortName } from "../shared/colors";
import { escapeHtml } from "../shared/dom";
import { activeEvent, setState, state, subscribe, type GraphMode } from "../shared/store";
import { Cube } from "../vector/cube";
import { ForceGraph } from "./force-graph";
import { DEFAULT_FORCES, FORCE_SLIDERS, loadForces, saveForces, type GraphForces } from "./forces";

const MODES: [GraphMode, string][] = [["graph", "Grafo"], ["vector", "Vectorial 3D"], ["both", "Ambos"]];

const MAX_LEGEND_ROWS = 12;

export function mountGraphView(host: HTMLElement) {
  host.innerHTML = `
    <div class="mode-switch" role="group" aria-label="Qué ver">
      ${MODES.map(([mode, label]) => `<button data-mode="${mode}">${label}</button>`).join("")}
    </div>
    <div class="split">
      <div class="graph-pane">
        <div class="graph-host" style="position:absolute;inset:0"></div>
        <details class="float-card graph-filters" style="top:60px;right:14px;width:240px;max-height:calc(100% - 80px);overflow:auto">
          <summary class="title">Filtros</summary>
          <label>Mostrar chunks <input type="checkbox" data-filter="chunks" checked></label>
          <label>Etiquetas <input type="checkbox" data-filter="labels" checked></label>
          <label class="col">Parecido mínimo entre documentos <span class="similarity-value"></span><input type="range" min="0" max="100" value="50" data-filter="similarity"></label>
          <hr>
          <span class="row"><span class="title">Fuerzas</span><button type="button" class="link-btn" data-action="reset-forces">Restablecer</button></span>
          ${FORCE_SLIDERS.map((slider) => `<label class="col"><span class="row"><span>${slider.label}</span><span class="force-value" data-force-value="${slider.key}"></span></span><input type="range" min="${slider.min}" max="${slider.max}" step="${slider.step}" data-force="${slider.key}"></label>`).join("")}
          <hr>
          <span class="title">Documentos</span>
          <div class="legend" style="display:flex;flex-direction:column;gap:6px;max-height:220px;overflow:auto"></div>
        </details>
      </div>
      <div class="cube-pane">
        <span class="corner-label">Base vectorial</span>
        <div class="cube-host" style="position:absolute;inset:0"></div>
      </div>
    </div>`;
  const graphPane = host.querySelector<HTMLElement>(".graph-pane")!;
  const cubePane = host.querySelector<HTMLElement>(".cube-pane")!;
  const legend = host.querySelector<HTMLElement>(".legend")!;
  const similarityValue = host.querySelector<HTMLElement>(".similarity-value")!;
  const openDocument = (documentId: number) => setState({ openDocument: documentId, view: "note" });
  const graph = new ForceGraph(host.querySelector<HTMLElement>(".graph-host")!, { compact: false, onPickDocument: openDocument });
  const cube = new Cube(host.querySelector<HTMLElement>(".cube-host")!, { compact: false, onPick: (chunk) => openDocument(chunk.document_id) });

  host.querySelector(".mode-switch")!.addEventListener("click", (event) => {
    const mode = (event.target as HTMLElement).closest<HTMLElement>("[data-mode]")?.dataset.mode as GraphMode | undefined;
    if (mode) setState({ graphMode: mode });
  });
  host.querySelectorAll<HTMLInputElement>("[data-filter]").forEach((input) => {
    input.addEventListener("input", () => {
      if (input.dataset.filter === "chunks") graph.setFilters({ showChunks: input.checked });
      if (input.dataset.filter === "labels") graph.setFilters({ showLabels: input.checked });
      if (input.dataset.filter === "similarity") {
        similarityValue.textContent = (Number(input.value) / 100).toFixed(2);
        graph.setFilters({ minSimilarity: Number(input.value) / 100 });
      }
    });
  });
  similarityValue.textContent = "0.50";

  const forceInputs = [...host.querySelectorAll<HTMLInputElement>("[data-force]")];
  function fillForces(forces: GraphForces) {
    forceInputs.forEach((input) => {
      const key = input.dataset.force as keyof GraphForces;
      input.value = String(forces[key]);
      host.querySelector(`[data-force-value="${key}"]`)!.textContent = String(forces[key]);
    });
  }
  forceInputs.forEach((input) => input.addEventListener("input", () => {
    const forces = { ...loadForces(), [input.dataset.force!]: Number(input.value) };
    fillForces(forces);
    saveForces(forces);
  }));
  host.querySelector("[data-action=reset-forces]")!.addEventListener("click", () => {
    fillForces(DEFAULT_FORCES);
    saveForces({ ...DEFAULT_FORCES });
  });
  fillForces(loadForces());

  const filters = host.querySelector<HTMLDetailsElement>(".graph-filters")!;
  let filtersMode: string | null = null;

  function syncMode() {
    if (filtersMode !== state.graphMode) {
      filtersMode = state.graphMode;
      filters.open = state.graphMode === "graph";
    }
    graphPane.style.display = state.graphMode === "vector" ? "none" : "";
    cubePane.style.display = state.graphMode === "graph" ? "none" : "";
    host.querySelectorAll<HTMLElement>("[data-mode]").forEach((button) => {
      const on = button.dataset.mode === state.graphMode;
      button.classList.toggle("is-active", on);
      button.setAttribute("aria-pressed", String(on));
    });
  }

  function renderLegend() {
    const shown = state.map.documents.slice(0, MAX_LEGEND_ROWS);
    const hidden = state.map.documents.length - shown.length;
    legend.innerHTML = shown.map((document) => `
      <span class="legend-row" title="${escapeHtml(document.name)}"><span class="swatch" style="background:${colorForDocument(document.id)}"></span>${escapeHtml(shortName(document.name))}</span>`).join("")
      + (hidden > 0 ? `<span class="legend-row meta">y ${hidden} más</span>` : "");
  }

  subscribe((current, previous) => {
    if (current.map !== previous.map) {
      graph.setData(current.map, { focusDocument: null });
      cube.setData(current.map);
      renderLegend();
    }
    if (current.graphMode !== previous.graphMode) syncMode();
    if (current.openDocument !== previous.openDocument) {
      graph.selectDocument(current.openDocument);
      cube.selectDocument(current.openDocument);
    }
    if (current.activeEvent !== previous.activeEvent) {
      const event = activeEvent();
      cube.showHits(event?.chunk_ids ?? [], event?.query_xyz ?? null);
      graph.showHits(event?.chunk_ids ?? []);
    }
  });
  syncMode();
}
