import { ForceGraph } from "../graph/force-graph";
import { api } from "../shared/api";
import { colorForDocument, shortName } from "../shared/colors";
import { escapeHtml, plainText } from "../shared/dom";
import { icon } from "../shared/icons";
import { activeEvent, setState, state, subscribe } from "../shared/store";
import { Cube } from "../vector/cube";

function panelHead(title: string, iconName: string, panel: "graph" | "cube") {
  return `
    <div class="panel-head">${icon(iconName)}${title}<span class="spacer"></span>
      <button class="icon-btn small" data-expand="${panel}" aria-label="Abrir vista completa">${icon("expand")}</button>
      <button class="icon-btn small" data-toggle="${panel}" aria-label="Esconder o mostrar">${icon("down")}</button>
    </div>`;
}

export function mountSidebar(host: HTMLElement) {
  host.className = "sidebar";
  host.setAttribute("aria-label", "Panel derecho");
  host.innerHTML = `
    <div class="side-head">Chunks parecidos</div>
    <div class="similar"></div>
    ${panelHead("Grafo local", "graph", "graph")}
    <div class="panel-body graph"></div>
    ${panelHead("Vector 3D", "cube", "cube")}
    <div class="panel-body cube"></div>`;
  const similar = host.querySelector<HTMLElement>(".similar")!;
  const graphBody = host.querySelector<HTMLElement>(".panel-body.graph")!;
  const cubeBody = host.querySelector<HTMLElement>(".panel-body.cube")!;
  const openDocument = (documentId: number) => setState({ openDocument: documentId, view: "note" });
  const graph = new ForceGraph(graphBody, { compact: true, onPickDocument: openDocument });
  const cube = new Cube(cubeBody, { compact: true, onPick: (chunk) => openDocument(chunk.document_id) });

  host.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    const toggle = target.closest<HTMLElement>("[data-toggle]")?.dataset.toggle;
    if (toggle === "graph") setState({ graphPanelOpen: !state.graphPanelOpen });
    if (toggle === "cube") setState({ cubePanelOpen: !state.cubePanelOpen });
    const expand = target.closest<HTMLElement>("[data-expand]")?.dataset.expand;
    if (expand) setState({ view: "graph", graphMode: expand === "graph" ? "graph" : "vector" });
    const documentId = target.closest<HTMLElement>("[data-document]")?.dataset.document;
    if (documentId) openDocument(Number(documentId));
  });

  async function loadSimilar() {
    if (state.openDocument === null) {
      similar.innerHTML = `<p class="empty">Abrí un documento para ver qué chunks de otros archivos se le parecen.</p>`;
      return;
    }
    const items = await api.similar(state.openDocument).catch(() => []);
    similar.innerHTML = items.map((item) => `
      <button class="card" data-document="${item.document_id}">
        <span class="row"><span class="swatch" style="background:${colorForDocument(item.document_id)}"></span><span>${escapeHtml(shortName(item.document))} #${item.position + 1}</span><span class="meta">${item.distance}</span></span>
        <span class="text">${escapeHtml(plainText(item.text))}</span>
      </button>`).join("") || `<p class="empty">No hay otros documentos todavía.</p>`;
  }

  function syncPanels() {
    graphBody.style.display = state.graphPanelOpen ? "" : "none";
    cubeBody.style.display = state.cubePanelOpen ? "" : "none";
    host.querySelector('[data-toggle="graph"]')!.innerHTML = icon(state.graphPanelOpen ? "down" : "right");
    host.querySelector('[data-toggle="cube"]')!.innerHTML = icon(state.cubePanelOpen ? "down" : "right");
    host.querySelector('[data-toggle="graph"]')!.setAttribute("aria-expanded", String(state.graphPanelOpen));
    host.querySelector('[data-toggle="cube"]')!.setAttribute("aria-expanded", String(state.cubePanelOpen));
  }

  subscribe((current, previous) => {
    if (current.map !== previous.map) {
      graph.setData(current.map, { focusDocument: current.openDocument });
      cube.setData(current.map);
    }
    if (current.openDocument !== previous.openDocument) {
      graph.setFilters({ focusDocument: current.openDocument });
      graph.selectDocument(current.openDocument);
      cube.selectDocument(current.openDocument);
      loadSimilar();
    }
    if (current.graphPanelOpen !== previous.graphPanelOpen || current.cubePanelOpen !== previous.cubePanelOpen) syncPanels();
    if (current.activeEvent !== previous.activeEvent) {
      const event = activeEvent();
      cube.showHits(event?.chunk_ids ?? [], event?.query_xyz ?? null);
      graph.showHits(event?.chunk_ids ?? []);
    }
    host.classList.toggle("is-hidden", current.view !== "note");
  });
  syncPanels();
  loadSimilar();
}
