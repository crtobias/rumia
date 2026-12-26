import { shortName } from "../shared/colors";
import type { RagEvent } from "../shared/api";
import { escapeHtml, plainText } from "../shared/dom";
import { icon } from "../shared/icons";
import { activeEvent, setState, state, subscribe } from "../shared/store";
import { READING_TOOLS, WRITING_TOOLS } from "../shared/tools";
import { Cube } from "../vector/cube";

const STAGES = ["Claude", "MCP", "Embeddings", "pgvector", "Storage"];
const STAGE_STEP_MS = 260;

function stagePath(event: RagEvent): number[] {
  const viaClaude = event.source === "claude";
  const start = viaClaude ? [0, 1] : [];
  if (event.tool.startsWith("search")) return [...start, 2, 3];
  if (READING_TOOLS.has(event.tool) || WRITING_TOOLS.has(event.tool)) return [...start, 4];
  return [...start, 3];
}

function toolLabel(event: RagEvent): string {
  return event.source === "app" ? `${event.tool} (app)` : event.tool;
}

function describeArgs(event: RagEvent): string {
  const { query, document_id: documentId, ...rest } = event.args as Record<string, unknown>;
  if (query) {
    const asked = rest.requested !== undefined && rest.requested !== null && rest.requested !== rest.limit ? `pidió ${rest.requested} → ` : "";
    return `“${query}”${rest.limit ? ` · ${asked}top ${rest.limit}` : ""}`;
  }
  if (documentId) return `documento ${documentId}`;
  return Object.entries(rest).map(([name, value]) => `${name}=${typeof value === "object" ? JSON.stringify(value) : value}`).join(" · ");
}

function timeOf(event: RagEvent): string {
  return new Date(event.created_at).toLocaleTimeString("es-AR", { hour12: false });
}

export function mountLiveView(host: HTMLElement) {
  host.innerHTML = `
    <div class="live">
      <aside class="live-list" aria-label="Pedidos">
        <div class="live-head"><span class="dot blink"></span><b>En vivo</b><span style="color:var(--muted)">· lo que pide Claude</span></div>
        <div class="events"></div>
      </aside>
      <section class="live-center">
        <div class="stages">
          ${STAGES.map((stage, index) => `<span class="stage" data-stage="${index}">${stage}</span>${index < STAGES.length - 1 ? `<span class="stage-arrow">${icon("right")}</span>` : ""}`).join("")}
          <span class="stage-note"></span>
        </div>
        <div class="live-stage"></div>
      </section>
      <aside class="live-results" aria-label="Resultados">
        <div class="side-head results-title">Chunks devueltos</div>
        <div class="results"></div>
      </aside>
    </div>`;
  const list = host.querySelector<HTMLElement>(".events")!;
  const results = host.querySelector<HTMLElement>(".results")!;
  const resultsTitle = host.querySelector<HTMLElement>(".results-title")!;
  const note = host.querySelector<HTMLElement>(".stage-note")!;
  const stageElements = [...host.querySelectorAll<HTMLElement>("[data-stage]")];
  const cube = new Cube(host.querySelector<HTMLElement>(".live-stage")!, {
    compact: false,
    onPick: (chunk) => setState({ openDocument: chunk.document_id, view: "note" }),
  });
  let stageTimers: number[] = [];

  list.addEventListener("click", (event) => {
    const id = (event.target as HTMLElement).closest<HTMLElement>("[data-event]")?.dataset.event;
    if (id) setState({ activeEvent: Number(id) });
  });

  function renderList() {
    if (!state.events.length) {
      list.innerHTML = `<p class="empty">Todavía no hay pedidos. Pedile a Claude que busque algo en Rumia (MCP en :8001) y lo vas a ver acá.</p>`;
      return;
    }
    list.innerHTML = [...state.events].reverse().map((event) => `
      <button class="event ${event.id === state.activeEvent ? "is-active" : ""}" data-event="${event.id}">
        <span class="row"><span class="swatch" style="width:8px;height:8px;flex-basis:8px;background:${event.id === state.activeEvent ? "var(--live)" : "var(--faint)"}"></span>
          <span class="tool" style="color:${event.tool.startsWith("search") ? "var(--live-text)" : READING_TOOLS.has(event.tool) ? "var(--ok)" : "var(--accent-text)"}">${escapeHtml(toolLabel(event))}</span>
          <span class="time">${timeOf(event)}</span></span>
        <span class="args">${escapeHtml(describeArgs(event))}</span>
        <span class="sum">${escapeHtml(event.summary)} · ${event.duration_ms} ms</span>
      </button>`).join("");
  }

  function animateStages(event: RagEvent | undefined) {
    stageTimers.forEach((timer) => window.clearTimeout(timer));
    stageElements.forEach((element) => element.classList.remove("is-on"));
    if (!event) {
      note.textContent = "Esperando el próximo pedido…";
      return;
    }
    const path = stagePath(event);
    stageTimers = path.map((stage, step) => window.setTimeout(() => stageElements[stage].classList.add("is-on"), step * STAGE_STEP_MS));
    note.textContent = event.tool.startsWith("search") ? "Buscando los chunks más parecidos" : READING_TOOLS.has(event.tool) ? "Abriendo el archivo original" : event.tool;
  }

  function renderResults(event: RagEvent | undefined) {
    const isRead = event !== undefined && READING_TOOLS.has(event.tool);
    resultsTitle.textContent = isRead ? "Chunks del archivo abierto" : "Chunks devueltos";
    if (!event?.chunk_ids.length) {
      results.innerHTML = `<p class="empty">${event ? "Este pedido no tocó chunks." : "Elegí un pedido."}</p>`;
      return;
    }
    const byId = new Map(state.map.chunks.map((chunk) => [chunk.id, chunk]));
    const names = new Map(state.map.documents.map((document) => [document.id, shortName(document.name)]));
    results.innerHTML = event.chunk_ids.map((id, index) => {
      const chunk = byId.get(id);
      const score = event.scores[index];
      return `
        <button class="card" data-document="${chunk?.document_id ?? ""}">
          <span class="row"><span style="font:12px var(--mono);color:#ffb39f">#${index + 1}</span><span>${escapeHtml(names.get(chunk?.document_id ?? -1) ?? "chunk")} #${(chunk?.position ?? 0) + 1}</span>
            <span class="meta">${score !== undefined ? `dist ${score.toFixed(2)}` : "leído"}</span></span>
          ${score !== undefined ? `<span class="bar"><div style="width:${Math.round(Math.max(0, 1 - score) * 100)}%"></div></span>` : ""}
          <span class="text">${escapeHtml(plainText(chunk?.preview ?? ""))}</span>
        </button>`;
    }).join("");
  }

  results.addEventListener("click", (event) => {
    const documentId = (event.target as HTMLElement).closest<HTMLElement>("[data-document]")?.dataset.document;
    if (documentId) setState({ openDocument: Number(documentId), view: "note" });
  });

  function showActive() {
    const event = activeEvent();
    cube.showHits(event?.chunk_ids ?? [], event?.query_xyz ?? null);
    animateStages(event);
    renderResults(event);
  }

  subscribe((current, previous) => {
    if (current.map !== previous.map) cube.setData(current.map);
    if (current.events !== previous.events || current.activeEvent !== previous.activeEvent) renderList();
    if (current.activeEvent !== previous.activeEvent) showActive();
    if (current.view === "live" && current.unseenLive) setState({ unseenLive: false });
  });
  renderList();
  showActive();
}
