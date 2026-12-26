import { api, type Chunk } from "../shared/api";
import { colorForDocument, documentKind, shortName } from "../shared/colors";
import { escapeHtml, toast } from "../shared/dom";
import { EDITABLE_KINDS, openEditor } from "./note-editor";
import { isTauri } from "../shared/bridge";
import { renderMarkdown, renderPlainText } from "./markdown";
import { setState, state, subscribe } from "../shared/store";
import { EDIT_REQUEST_EVENT } from "../explorer/tree-actions";

const FLASH_MS = 2200;
const EMPTY_TEXTS: Record<string, string> = {
  imagen: "Nadie describió esta imagen todavía, así que no aparece en la búsqueda. Pedíselo a tu agente o activá la lectura de imágenes en Conexión.",
  archivo: "Rumia guarda este archivo, pero no lee lo que tiene adentro.",
};

async function openExternal(href: string) {
  if (!/^(https?:|mailto:)/i.test(href)) return toast(href);
  if (!isTauri) return void window.open(href, "_blank", "noopener");
  const { openUrl } = await import("@tauri-apps/plugin-opener");
  openUrl(href).catch(() => toast("No se pudo abrir el link"));
}

function noteKey(name: string): string {
  return shortName(name).toLowerCase().replace(/\.(md|markdown|txt|pdf)$/, "");
}

function findNote(target: string): number | null {
  const key = target.toLowerCase();
  return state.map.documents.find((document) => noteKey(document.name) === key)?.id ?? null;
}

function tint(color: string, alpha: string) {
  return `${color}${alpha}`;
}

export function mountNoteView(host: HTMLElement) {
  host.innerHTML = `
    <div class="note-bar"><span class="path"></span>
      <button class="pill-btn edit-note" hidden>Editar</button>
      <label>Ver chunks <input type="checkbox" checked></label>
    </div>
    <div class="note-scroll"><article class="note"></article></div>`;
  const path = host.querySelector<HTMLElement>(".path")!;
  const article = host.querySelector<HTMLElement>(".note")!;
  const toggle = host.querySelector<HTMLInputElement>("input[type=checkbox]")!;
  const editButton = host.querySelector<HTMLButtonElement>(".edit-note")!;
  let loadedFor: number | null = null;
  let chunks: Chunk[] = [];
  let editing = false;

  function stopEditing() {
    editing = false;
    load();
  }

  editButton.addEventListener("click", () => {
    if (loadedFor === null || editing) return;
    editing = true;
    editButton.hidden = true;
    openEditor(article, { documentId: loadedFor, oldChunks: chunks, onDone: stopEditing });
  });

  window.addEventListener(EDIT_REQUEST_EVENT, async (event) => {
    const documentId = (event as CustomEvent<number>).detail;
    await load();
    if (loadedFor === documentId && !editing) editButton.click();
  });

  toggle.addEventListener("change", () => setState({ showChunkTints: toggle.checked }));
  article.addEventListener("click", (event) => {
    const external = (event.target as HTMLElement).closest<HTMLAnchorElement>("a.external");
    if (external) {
      event.preventDefault();
      openExternal(external.getAttribute("href") ?? "");
      return;
    }
    const link = (event.target as HTMLElement).closest<HTMLAnchorElement>("a.wikilink");
    if (!link) return;
    event.preventDefault();
    const documentId = findNote(link.dataset.note ?? "");
    if (documentId !== null) setState({ openDocument: documentId, view: "note" });
    else toast(`No hay ninguna nota "${link.dataset.note}" indexada`);
  });

  async function load() {
    if (editing) return;
    const documentId = state.openDocument;
    const summary = state.map.documents.find((document) => document.id === documentId);
    if (!summary) {
      path.textContent = "";
      article.innerHTML = `<p class="empty">Elegí un documento del explorador, o subí uno.</p>`;
      loadedFor = null;
      editButton.hidden = true;
      return;
    }
    loadedFor = summary.id;
    editButton.hidden = !EDITABLE_KINDS.includes(documentKind(summary.name, summary.mime));
    path.textContent = summary.name.includes("/") ? summary.name.split("/").slice(0, -1).join(" / ") : documentKind(summary.name, summary.mime);
    chunks = await api.chunks(summary.id).catch(() => []);
    if (loadedFor !== summary.id) return;
    const color = colorForDocument(summary.id);
    const kind = documentKind(summary.name, summary.mime);
    const picture = kind === "imagen" ? `<img class="note-image" src="${api.fileUrl(summary.id)}" alt="${escapeHtml(shortName(summary.name))}">` : "";
    const render = documentKind(summary.name, summary.mime) === "markdown" ? renderMarkdown : renderPlainText;
    article.innerHTML = `
      <h1>${escapeHtml(shortName(summary.name).replace(/\.[^.]+$/, ""))}</h1>
      <div class="chips"><span class="chip">${chunks.length} chunks</span><span class="chip">${escapeHtml(summary.mime)}</span></div>
      ${picture}
      ${chunks.map((chunk, index) => `
        <section class="chunk" data-chunk="${chunk.id}" style="background:${tint(color, index % 2 ? "14" : "0d")};border-color:${tint(color, "30")}">
          <span class="chunk-tag">#${index + 1} · ${chunk.text.length} letras</span><div class="md">${render(chunk.text)}</div>
        </section>`).join("") || `<p class="empty">${EMPTY_TEXTS[kind] ?? "Todavía no tiene chunks (se está procesando o falló)."}</p>`}`;
    article.classList.toggle("plain", !state.showChunkTints);
  }

  function flash(chunkIds: number[]) {
    chunkIds.forEach((id) => {
      const element = article.querySelector<HTMLElement>(`[data-chunk="${id}"]`);
      if (!element) return;
      element.classList.add("flash");
      window.setTimeout(() => element.classList.remove("flash"), FLASH_MS);
    });
  }

  subscribe((current, previous) => {
    if (current.openDocument !== previous.openDocument && editing) editing = false;
    if (current.openDocument !== previous.openDocument || current.map !== previous.map) load();
    if (current.showChunkTints !== previous.showChunkTints) {
      toggle.checked = current.showChunkTints;
      article.classList.toggle("plain", !current.showChunkTints);
    }
    if (current.activeEvent !== previous.activeEvent) {
      const event = current.events.find((item) => item.id === current.activeEvent);
      if (event) flash(event.chunk_ids);
    }
  });
  load();
}
