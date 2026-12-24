import { api, type DocumentSummary, type SearchHit } from "../shared/api";
import { escapeHtml, h, toast, plainText } from "../shared/dom";
import { icon } from "../shared/icons";
import { setState, state, subscribe } from "../shared/store";
import { ancestors, buildTree, fileName, type FolderNode } from "./document-tree";
import { fromDrop, fromInput, importFiles, type ImportProgress, type PickedFile } from "./import-files";

export function mountExplorer(host: HTMLElement, refreshMap: () => Promise<void>) {
  host.className = "explorer";
  host.setAttribute("aria-label", "Explorador");
  host.innerHTML = `
    <div class="explorer-tools">
      <button class="icon-btn small" data-action="upload" aria-label="Subir archivos" title="Subir archivos">${icon("upload")}</button>
      <button class="icon-btn small" data-action="folder" aria-label="Importar carpeta" title="Importar carpeta">${icon("folder")}</button>
      <button class="icon-btn small" data-action="refresh" aria-label="Recargar" title="Recargar">${icon("refresh")}</button>
      <input type="file" data-input="files" multiple hidden>
      <input type="file" data-input="folder" webkitdirectory hidden>
    </div>
    <div class="explorer-search"><input type="search" placeholder="Buscar en los chunks…" aria-label="Buscar en los chunks"></div>
    <nav class="tree" aria-label="Documentos"></nav>
    <div class="import-progress" hidden></div>
    <div class="vault"><span class="brand-mark" aria-hidden="true"></span>rumia<span class="status"></span></div>`;
  const tree = host.querySelector<HTMLElement>(".tree")!;
  const filesInput = host.querySelector<HTMLInputElement>("[data-input=files]")!;
  const folderInput = host.querySelector<HTMLInputElement>("[data-input=folder]")!;
  const searchInput = host.querySelector<HTMLInputElement>("input[type=search]")!;
  const status = host.querySelector<HTMLElement>(".status")!;
  const progressBox = host.querySelector<HTMLElement>(".import-progress")!;
  const openFolders = new Set<string>();
  let hits: SearchHit[] | null = null;
  let importing = false;

  function fileRow(document: DocumentSummary, depth: number) {
    const active = document.id === state.openDocument ? "is-active" : "";
    return `<button class="tree-row file ${active}" style="--depth:${depth}" data-document="${document.id}" title="${escapeHtml(document.name)}">
      <span class="name">${escapeHtml(fileName(document.name))}</span><span class="tag">${document.chunks}</span></button>`;
  }

  function folderRows(folder: FolderNode, depth: number): string {
    const folders = folder.folders.map((child) => {
      const open = openFolders.has(child.path);
      const row = `<button class="tree-row folder" style="--depth:${depth}" data-folder="${escapeHtml(child.path)}" aria-expanded="${open}">
        ${icon(open ? "down" : "right")}<span class="name">${escapeHtml(child.name)}</span><span class="tag">${child.count}</span></button>`;
      return open ? row + folderRows(child, depth + 1) : row;
    }).join("");
    return folders + folder.files.map((document) => fileRow(document, depth)).join("");
  }

  function renderHits(found: SearchHit[]) {
    tree.innerHTML = found.length
      ? found.map((hit) => `
        <button class="card" data-document="${hit.document_id}" style="margin-bottom:6px">
          <span class="row"><span>${escapeHtml(fileName(hit.document))}</span><span class="meta">${hit.distance}</span></span>
          <span class="text">${escapeHtml(plainText(hit.text))}</span>
        </button>`).join("")
      : `<p class="empty">Nada parecido.</p>`;
  }

  function renderTree() {
    if (hits) return renderHits(hits);
    const root = buildTree(state.map.documents);
    if (root.folders.length === 1 && !root.files.length && !openFolders.size) openFolders.add(root.folders[0].path);
    tree.innerHTML = folderRows(root, 0)
      || `<p class="empty">No hay documentos. Subí archivos, importá una carpeta o arrastrala acá.</p>`;
  }

  function revealOpenDocument() {
    const document = state.map.documents.find((item) => item.id === state.openDocument);
    if (document) ancestors(document.name).forEach((path) => openFolders.add(path));
  }

  function renderStatus() {
    status.className = `status ${state.connected ? "ok" : "bad"}`;
    status.textContent = state.connected ? "● conectado" : "● sin conexión";
  }

  function renderProgress(progress: ImportProgress) {
    const percent = progress.total ? Math.round((progress.done / progress.total) * 100) : 100;
    progressBox.hidden = false;
    progressBox.innerHTML = `
      <span class="row"><span>Subiendo ${progress.done} de ${progress.total}</span><span class="meta">${percent}%</span></span>
      <span class="bar"><span style="width:${percent}%"></span></span>
      <span class="meta">${progress.added} nuevos · ${progress.updated} cambiados · ${progress.unchanged} iguales${progress.failed ? ` · ${progress.failed} con error` : ""}</span>`;
  }

  async function runImport(picked: PickedFile[]) {
    if (importing) {
      toast("Ya hay una importación en curso");
      return;
    }
    if (!picked.length) return;
    importing = true;
    const result = await importFiles(picked, renderProgress);
    importing = false;
    progressBox.hidden = true;
    const queued = result.added + result.updated;
    toast(`${queued} en la cola · ${result.unchanged} ya estaban · ${result.skipped} salteados${result.failed ? ` · ${result.failed} con error` : ""}`);
    await refreshMap();
  }

  tree.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    const folder = target.closest<HTMLElement>("[data-folder]")?.dataset.folder;
    if (folder !== undefined) {
      openFolders.has(folder) ? openFolders.delete(folder) : openFolders.add(folder);
      renderTree();
      return;
    }
    const documentId = target.closest<HTMLElement>("[data-document]")?.dataset.document;
    if (documentId) setState({ openDocument: Number(documentId), view: "note" });
  });

  searchInput.addEventListener("keydown", async (event) => {
    if (event.key === "Escape") {
      searchInput.value = "";
      hits = null;
      renderTree();
    }
    if (event.key !== "Enter") return;
    const query = searchInput.value.trim();
    hits = query ? await api.search(query).catch(() => []) : null;
    renderTree();
  });

  host.querySelector("[data-action=upload]")!.addEventListener("click", () => filesInput.click());
  host.querySelector("[data-action=folder]")!.addEventListener("click", () => folderInput.click());
  host.querySelector("[data-action=refresh]")!.addEventListener("click", () => refreshMap());
  [filesInput, folderInput].forEach((input) => input.addEventListener("change", () => {
    const picked = fromInput(input.files);
    input.value = "";
    runImport(picked);
  }));

  mountDropZone((picked) => runImport(picked));

  subscribe((current, previous) => {
    if (current.openDocument !== previous.openDocument) revealOpenDocument();
    if (current.map !== previous.map || current.openDocument !== previous.openDocument) renderTree();
    if (current.connected !== previous.connected) renderStatus();
  });
  renderTree();
  renderStatus();
}

function mountDropZone(onDrop: (picked: PickedFile[]) => void) {
  const overlay = h("div", "drop-overlay");
  overlay.innerHTML = `<div>${icon("folder")}<strong>Soltá la carpeta o los archivos</strong><span>Se leen .md, .txt y .pdf de todas las subcarpetas</span></div>`;
  document.body.append(overlay);
  let depth = 0;
  const carriesFiles = (event: DragEvent) => event.dataTransfer?.types.includes("Files") ?? false;
  window.addEventListener("dragenter", (event) => {
    if (!carriesFiles(event)) return;
    depth += 1;
    overlay.classList.add("is-on");
  });
  window.addEventListener("dragleave", () => {
    depth = Math.max(0, depth - 1);
    if (!depth) overlay.classList.remove("is-on");
  });
  window.addEventListener("dragover", (event) => {
    if (carriesFiles(event)) event.preventDefault();
  });
  window.addEventListener("drop", async (event) => {
    if (!event.dataTransfer || !carriesFiles(event)) return;
    event.preventDefault();
    depth = 0;
    overlay.classList.remove("is-on");
    onDrop(await fromDrop(event.dataTransfer.items));
  });
}
