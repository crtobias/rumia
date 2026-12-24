import { api, type Chunk } from "../shared/api";
import { colorForDocument, documentKind, shortName } from "../shared/colors";
import { escapeHtml, toast } from "../shared/dom";
import { EDITABLE_KINDS, openEditor } from "./note-editor";
import { setState, state, subscribe } from "../shared/store";

const FLASH_MS = 2200;

const WIKI_LINK = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g;

function renderWikiLinks(html: string): string {
  return html.replace(WIKI_LINK, (_, target: string, alias?: string) =>
    `<a class="wikilink" href="#" data-note="${target.trim()}">${(alias ?? target).trim()}</a>`);
}

function renderInline(html: string): string {
  return html
    .replace(/`([^`\n]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
}

function renderChunkText(text: string): string {
  const headings = escapeHtml(text.trim()).replace(/^#{1,6} (.+)$\n*/gm, (_, title) => `<span class="md-h">${title}</span>`);
  return renderWikiLinks(renderInline(headings));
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

  toggle.addEventListener("change", () => setState({ showChunkTints: toggle.checked }));
  article.addEventListener("click", (event) => {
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
    article.innerHTML = `
      <h1>${escapeHtml(shortName(summary.name).replace(/\.[^.]+$/, ""))}</h1>
      <div class="chips"><span class="chip">${chunks.length} chunks</span><span class="chip">${escapeHtml(summary.mime)}</span></div>
      ${chunks.map((chunk, index) => `
        <section class="chunk" data-chunk="${chunk.id}" style="background:${tint(color, index % 2 ? "14" : "0d")};border-color:${tint(color, "30")}">
          <span class="chunk-tag">#${index + 1} · ${chunk.text.length} letras</span>${renderChunkText(chunk.text)}
        </section>`).join("") || `<p class="empty">Todavía no tiene chunks (se está procesando o falló).</p>`}`;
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
