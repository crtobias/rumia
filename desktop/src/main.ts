import { loadRecall, mountSettingsDialog } from "./settings/settings-dialog";
import { waitForServer } from "./setup/boot-screen";
import { mountSetupDialog, setupPill } from "./setup/setup-dialog";
import { documentKind, shortName } from "./shared/colors";
import { mountExplorer } from "./explorer/explorer";
import { mountGraphView } from "./graph/graph-view";
import { mountLiveView } from "./live/live-view";
import { mountNoteView } from "./note/note-view";
import { api, API_URL, type DocumentSummary, type RagEvent } from "./shared/api";
import { escapeHtml, h } from "./shared/dom";
import { icon } from "./shared/icons";
import { setState, state, subscribe, type View } from "./shared/store";
import { mountSidebar } from "./sidebar/sidebar";
import { startTheme } from "./shared/theme";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { mountConnectionView } from "./connection/connection-view";
import { WRITING_TOOLS } from "./shared/tools";
import { isTauri, onBroadcast } from "./shared/bridge";
import { mountHomeView } from "./widgets/home-view";
import { reopenPopouts } from "./widgets/popout";
import { mountWidgetWindow } from "./widgets/widget-window";

const MAP_REFRESH_MS = 5000;
const VERSION_POLL_MS = 3000;
const MAP_REFETCH_WHILE_INDEXING_MS = 10000;
const MAX_EVENTS = 200;
const CHUNKS_PER_BATCH = 8;
const MIN_EVENT_MS = 1600;
const VIEWS: [View, string, string][] = [["home", "Inicio", "home"], ["note", "Documentos", "file"], ["graph", "Grafo y vector", "graph"], ["live", "En vivo", "live"], ["connection", "Conexión", "plug"]];

let lastMapFetch = 0;

function firstReadable(documents: DocumentSummary[]): number | null {
  const note = documents.find((document) => documentKind(document.name, document.mime) === "markdown");
  return (note ?? documents[0])?.id ?? null;
}

async function refreshMap() {
  const map = await api.map().catch(() => null);
  lastMapFetch = performance.now();
  if (!map) {
    setState({ connected: false });
    return;
  }
  const openDocument = state.openDocument ?? firstReadable(map.documents);
  setState(map.version === state.map.version ? { connected: true, openDocument } : { map, connected: true, openDocument });
}

async function pollVersion() {
  const current = await api.mapVersion().catch(() => null);
  window.setTimeout(pollVersion, current?.pending || current?.without_vector || !current ? VERSION_POLL_MS : MAP_REFRESH_MS);
  if (!current) {
    setState({ connected: false });
    return;
  }
  const pending = current.pending + Math.ceil((current.without_vector ?? 0) / CHUNKS_PER_BATCH);
  if (pending !== state.pendingJobs || !state.connected) setState({ pendingJobs: pending, connected: true });
  if (!state.settingsOpen) loadRecall();
  const stale = current.version !== state.map.version;
  const indexing = pending > 0;
  if (stale && (!indexing || performance.now() - lastMapFetch > MAP_REFETCH_WHILE_INDEXING_MS)) await refreshMap();
}

const queue: number[] = [];
let showingSince = 0;
let queueTimer = 0;

function playQueue() {
  window.clearTimeout(queueTimer);
  const wait = MIN_EVENT_MS - (performance.now() - showingSince);
  if (wait > 0) {
    queueTimer = window.setTimeout(playQueue, wait);
    return;
  }
  const next = queue.shift();
  if (next === undefined) return;
  showingSince = performance.now();
  setState({ activeEvent: next });
  if (queue.length) queueTimer = window.setTimeout(playQueue, MIN_EVENT_MS);
}

function receive(event: RagEvent) {
  if (state.events.some((item) => item.id === event.id)) return;
  setState({ events: [...state.events, event].slice(-MAX_EVENTS), unseenLive: state.view !== "live" });
  queue.push(event.id);
  playQueue();
  if (WRITING_TOOLS.has(event.tool)) window.setTimeout(refreshMap, 3000);
}

async function connectEvents() {
  const recent = await api.events().catch(() => []);
  setState({ events: recent, activeEvent: recent.at(-1)?.id ?? null });
  const stream = api.eventStream(recent.at(-1)?.id ?? 0);
  stream.onopen = () => setState({ connected: true });
  stream.onerror = () => setState({ connected: false });
  stream.onmessage = (message) => receive(JSON.parse(message.data));
}

function mountRibbon(host: HTMLElement) {
  host.className = "ribbon";
  host.setAttribute("aria-label", "Vistas");
  host.innerHTML = `${VIEWS.map(([view, label, iconName]) => `<button class="icon-btn" data-view="${view}" aria-label="${label}" title="${label}">${icon(iconName)}</button>`).join("")}<span class="grow"></span><button class="icon-btn" data-action="settings" aria-label="Ajustes" title="Ajustes">${icon("settings")}</button>`;
  host.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    if (target.closest("[data-action=settings]")) return setState({ settingsOpen: true });
    const view = target.closest<HTMLElement>("[data-view]")?.dataset.view as View | undefined;
    if (view) setState({ view });
  });
  const sync = () => host.querySelectorAll<HTMLElement>("[data-view]").forEach((button) => {
    const view = button.dataset.view as View;
    button.classList.toggle("is-active", view === state.view);
    button.innerHTML = icon(VIEWS.find(([name]) => name === view)![2]) + (view === "live" && state.unseenLive ? '<span class="badge"></span>' : "");
  });
  subscribe(sync);
  sync();
}

function mountTabs(host: HTMLElement) {
  host.className = "tabs";
  host.setAttribute("role", "tablist");
  host.addEventListener("click", (event) => {
    const view = (event.target as HTMLElement).closest<HTMLElement>("[data-view]")?.dataset.view as View | undefined;
    if (view) setState({ view });
  });
  const sync = () => {
    const documentName = state.map.documents.find((document) => document.id === state.openDocument)?.name ?? "Sin documento";
    const labels: Record<View, string> = { home: "Inicio", note: escapeHtml(shortName(documentName)), graph: "Grafo y vector", live: `${state.unseenLive ? '<span class="dot blink"></span>' : ""}En vivo`, connection: "Conexión" };
    host.innerHTML = VIEWS.map(([view]) => `<button class="tab ${view === state.view ? "is-active" : ""}" role="tab" aria-selected="${view === state.view}" data-view="${view}">${labels[view]}</button>`).join("");
  };
  subscribe((current, previous) => {
    if (current.view !== previous.view || current.openDocument !== previous.openDocument || current.unseenLive !== previous.unseenLive || current.map !== previous.map) sync();
  });
  sync();
}

function mountStatusBar(host: HTMLElement) {
  host.className = "statusbar";
  const sync = () => {
    const last = state.events.at(-1);
    host.innerHTML = `
      <span>${state.map.documents.length} documentos</span>
      <span>${state.map.documents.reduce((total, document) => total + document.chunks, 0)} chunks</span>
      ${state.recall ? `<button class="recall-pill" data-action="settings" title="Cambiar el recall">recall · top ${state.recall.top_k}${state.recall.max_distance !== null ? ` · ≤ ${state.recall.max_distance.toFixed(2)}` : ""}${state.recall.override_agent ? " · fijo" : ""}</button>` : ""}
      ${setupPill(state.setup)}
      ${state.pendingJobs ? `<span class="indexing">indexando · ${state.pendingJobs} en cola</span>` : ""}
      <span>${last ? `último pedido: ${escapeHtml(last.tool)}` : "sin pedidos"}</span>
      <span class="${state.connected ? "ok" : "bad"}">● ${state.connected ? `API ${new URL(API_URL).host}` : "sin conexión con la API"}</span>`;
  };
  subscribe(sync);
  sync();
}

function mountApp(root: HTMLElement) {
  root.className = "app";
  const workspace = h("div", "workspace");
  const ribbon = h("nav");
  const explorer = h("aside");
  const main = h("main", "main");
  const tabs = h("div");
  const views: Record<View, HTMLElement> = { home: h("section", "view"), note: h("section", "view"), graph: h("section", "view"), live: h("section", "view"), connection: h("section", "view") };
  const sidebar = h("aside");
  const statusBar = h("footer");
  main.append(tabs, ...Object.values(views));
  workspace.append(ribbon, explorer, main, sidebar);
  root.append(workspace, statusBar);

  mountRibbon(ribbon);
  mountExplorer(explorer, refreshMap);
  mountTabs(tabs);
  mountNoteView(views.note);
  mountGraphView(views.graph);
  mountLiveView(views.live);
  mountHomeView(views.home);
  mountConnectionView(views.connection);
  mountSidebar(sidebar);
  mountStatusBar(statusBar);
  mountSettingsDialog();
  mountSetupDialog();
  statusBar.addEventListener("click", (event) => {
    if ((event.target as HTMLElement).closest("[data-action=settings]")) setState({ settingsOpen: true });
    if ((event.target as HTMLElement).closest("[data-action=setup]")) setState({ setupOpen: true });
  });

  const showView = () => Object.entries(views).forEach(([name, element]) => { element.style.display = name === state.view ? "" : "none"; });
  subscribe((current, previous) => { if (current.view !== previous.view) showView(); });
  showView();
}

function followWidgets() {
  onBroadcast((message) => {
    if (message.type === "open-document") setState({ view: "note", openDocument: message.documentId });
    else if (message.type === "open-view") setState({ view: message.view as View });
    else return;
    if (isTauri()) getCurrentWindow().setFocus().catch(() => undefined);
  });
}

const root = document.querySelector<HTMLElement>("#app")!;
const widgetId = new URLSearchParams(location.search).get("widget");
startTheme();
if (widgetId) mountWidgetWindow(root, widgetId);
else waitForServer().then(startApp);

function startApp() {
  mountApp(root);
  refreshMap();
  connectEvents();
  loadRecall();
  pollVersion();
  followWidgets();
  reopenPopouts();
}
