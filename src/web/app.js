const CHUNK_COLORS = [
  ["#3451c6", "#f3f5fd"],
  ["#1f7a4d", "#f1f8f4"],
  ["#9a6200", "#fdf7ec"],
  ["#8a3ab9", "#f8f2fc"],
  ["#c4314b", "#fdf2f4"],
  ["#0f7490", "#eff8fa"],
];

const ICONS = {
  file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/>',
  image: '<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>',
  pdf: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
  markdown: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="m9 15 2-2-2-2"/><path d="M13 17h2"/>',
  close: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  external: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
};

const STATUS_LABELS = { pending: "en cola", running: "procesando", done: "listo", failed: "falló" };

const state = {
  strategies: {},
  files: [],
  selectedFile: null,
  documents: [],
  selectedDocument: null,
  documentChunking: null,
  results: [],
  selectedResult: null,
};

const $ = (selector) => document.querySelector(selector);

function icon(name) {
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
}

function escapeHtml(text) {
  return String(text ?? "").replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

function toast(message, isError = false) {
  const element = $("#toast");
  element.textContent = message;
  element.classList.toggle("is-error", isError);
  element.classList.add("is-visible");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => element.classList.remove("is-visible"), 2600);
}

async function api(path, options = {}) {
  const response = await fetch(path, options);
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(typeof body.detail === "string" ? body.detail : `Error ${response.status}`);
  }
  return response.status === 204 ? null : response.json();
}

function kindOf(name, mime = "") {
  const extension = name.toLowerCase().split(".").pop();
  if (extension === "pdf" || mime === "application/pdf") return "pdf";
  if (["png", "jpg", "jpeg", "webp", "gif"].includes(extension) || mime.startsWith("image/")) return "image";
  if (["md", "markdown"].includes(extension)) return "markdown";
  return "file";
}

function defaultChunking(kind) {
  if (kind === "markdown") return withDefaults("markdown");
  if (kind === "pdf") return withDefaults("paragraph");
  return withDefaults("fixed");
}

function withDefaults(strategy) {
  const params = state.strategies[strategy]?.params ?? {};
  return { strategy, ...Object.fromEntries(Object.entries(params).map(([name, [value]]) => [name, value])) };
}

function chunkingLabel(chunking) {
  if (!chunking || chunking.strategy === "vision") return "visión";
  const label = state.strategies[chunking.strategy]?.label ?? chunking.strategy;
  const values = Object.entries(chunking).filter(([name]) => name !== "strategy").map(([, value]) => value);
  return values.length ? `${label} · ${values.join("/")}` : label;
}

function locationChips(location = {}) {
  const chips = [];
  if (location.page) chips.push(`pág. ${location.page}`);
  if (location.heading) chips.push(location.heading);
  if (location.start !== undefined) chips.push(`${location.start}–${location.end}`);
  return chips.map((chip) => `<span class="chip">${escapeHtml(chip)}</span>`).join("");
}

function renderChunk(chunk, index) {
  const [color, background] = CHUNK_COLORS[index % CHUNK_COLORS.length];
  return `
    <div class="chunk" style="--chunk-color:${color};--chunk-bg:${background}">
      <div class="chunk-meta"><span>#${index + 1}</span><span>${chunk.text.length} letras</span>${locationChips(chunk.location)}</div>
      <div class="chunk-text">${escapeHtml(chunk.text)}</div>
    </div>`;
}

function renderStats(chunks) {
  const sizes = chunks.map((chunk) => chunk.text.length);
  const average = sizes.length ? Math.round(sizes.reduce((sum, size) => sum + size, 0) / sizes.length) : 0;
  return `
    <div class="stats">
      <div class="stat"><b>${chunks.length}</b><span class="muted">chunks</span></div>
      <div class="stat"><b>${average}</b><span class="muted">letras promedio</span></div>
      <div class="stat"><b>${sizes.length ? Math.max(...sizes) : 0}</b><span class="muted">el más largo</span></div>
    </div>`;
}

function renderChunkingControls(chunking, kind) {
  if (kind === "image") {
    return `<p class="muted">Las imágenes no se cortan: un modelo de visión local las describe (texto, nodos de un grafo, datos de un gráfico) y esa descripción es lo que se busca.</p>`;
  }
  const strategy = state.strategies[chunking.strategy];
  const buttons = Object.entries(state.strategies)
    .map(([name, item]) => `<button class="strategy ${name === chunking.strategy ? "is-active" : ""}" data-strategy="${name}">${item.label}</button>`)
    .join("");
  const sliders = Object.entries(strategy.params)
    .map(([name, [, min, max]]) => `
      <label class="param">
        <span class="param-label">${paramLabel(name)} <b>${chunking[name]}</b></span>
        <input type="range" min="${min}" max="${max}" step="${max > 100 ? 50 : 1}" value="${chunking[name]}" data-param="${name}">
      </label>`)
    .join("");
  return `
    <div class="strategies">${buttons}</div>
    <p class="muted small">${strategy.help}</p>
    ${sliders ? `<div class="params">${sliders}</div>` : ""}`;
}

function paramLabel(name) {
  return { size: "Tamaño (letras)", overlap: "Se pisa con el anterior", max_size: "Máximo (letras)", per_chunk: "Oraciones por chunk", level: "Nivel de título" }[name] ?? name;
}

function bindChunkingControls(container, currentChunking, onChange) {
  container.querySelectorAll("[data-strategy]").forEach((button) =>
    button.addEventListener("click", () => onChange(withDefaults(button.dataset.strategy), true)),
  );
  container.querySelectorAll("[data-param]").forEach((input) => {
    input.addEventListener("input", () => {
      input.previousElementSibling.querySelector("b").textContent = input.value;
      onChange({ ...currentChunking(), [input.dataset.param]: Number(input.value) }, false);
    });
  });
}

function debounce(action, wait) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => action(...args), wait);
  };
}

function addFiles(fileList) {
  for (const file of fileList) {
    const kind = kindOf(file.name, file.type);
    state.files.push({ id: crypto.randomUUID(), file, kind, chunking: defaultChunking(kind), preview: null });
  }
  if (!state.selectedFile && state.files.length) state.selectedFile = state.files[0].id;
  renderFiles();
  renderEditor();
}

function selectedUpload() {
  return state.files.find((item) => item.id === state.selectedFile);
}

function renderFiles() {
  $("#file-empty").hidden = state.files.length > 0;
  $("#upload-all").disabled = state.files.length === 0;
  $("#upload-all").textContent = state.files.length > 1 ? `Subir ${state.files.length} archivos` : "Subir archivo";
  $("#file-list").innerHTML = state.files
    .map((item) => `
      <li>
        <div class="item ${item.id === state.selectedFile ? "is-active" : ""}" data-file="${item.id}" role="button" tabindex="0">
          ${icon(item.kind)}
          <span class="item-body">
            <span class="item-name">${escapeHtml(item.file.name)}</span>
            <span class="muted small">${chunkingLabel(item.kind === "image" ? null : item.chunking)}${item.preview ? ` · ${item.preview.total} chunks` : ""}</span>
          </span>
          <button class="secondary" data-remove="${item.id}" aria-label="Sacar">${icon("close")}</button>
        </div>
      </li>`)
    .join("");
}

function renderEditor() {
  const item = selectedUpload();
  const container = $("#chunk-editor");
  if (!item) {
    container.innerHTML = '<div class="empty muted">Elegí un archivo para ver cómo se corta.</div>';
    return;
  }
  container.innerHTML = `
    <div class="editor-head">
      <h2>${escapeHtml(item.file.name)}</h2>
      ${state.files.length > 1 && item.kind !== "image" ? '<button class="secondary" id="apply-all">Usar este corte en todos</button>' : ""}
    </div>
    ${renderChunkingControls(item.chunking, item.kind)}
    <div id="upload-preview"><div class="skeleton"></div></div>`;
  bindChunkingControls(container, () => item.chunking, (chunking, rerender) => {
    item.chunking = chunking;
    if (rerender) renderEditor();
    else refreshUploadPreview();
  });
  $("#apply-all")?.addEventListener("click", applyChunkingToAll);
  refreshUploadPreview.now();
}

function applyChunkingToAll() {
  const source = selectedUpload();
  state.files.filter((item) => item.kind !== "image").forEach((item) => {
    item.chunking = { ...source.chunking };
    item.preview = null;
  });
  renderFiles();
  toast("Mismo corte en todos los archivos");
}

async function loadUploadPreview() {
  const item = selectedUpload();
  if (!item) return;
  const form = new FormData();
  form.append("file", item.file);
  form.append("chunking", JSON.stringify(item.chunking));
  try {
    item.preview = await api("/chunking/preview", { method: "POST", body: form });
    if (item !== selectedUpload()) return;
    $("#upload-preview").innerHTML = `${renderStats(item.preview.chunks)}<div class="chunks">${item.preview.chunks.map(renderChunk).join("")}</div>`;
    renderFiles();
  } catch (error) {
    $("#upload-preview").innerHTML = `<p class="status-failed">No se pudo previsualizar: ${escapeHtml(error.message)}</p>`;
  }
}

const refreshUploadPreview = debounce(loadUploadPreview, 250);
refreshUploadPreview.now = loadUploadPreview;

async function uploadAll() {
  const button = $("#upload-all");
  button.disabled = true;
  button.textContent = "Subiendo…";
  let uploaded = 0;
  for (const item of [...state.files]) {
    const form = new FormData();
    form.append("file", item.file);
    form.append("chunking", JSON.stringify(item.chunking));
    try {
      await api("/documents", { method: "POST", body: form });
      state.files = state.files.filter((other) => other !== item);
      uploaded += 1;
    } catch (error) {
      toast(`${item.file.name}: ${error.message}`, true);
    }
  }
  state.selectedFile = state.files[0]?.id ?? null;
  renderFiles();
  renderEditor();
  if (uploaded) {
    toast(`${uploaded} subido${uploaded > 1 ? "s" : ""}. Se están procesando.`);
    await loadDocuments();
    showView("documents");
  }
}

async function loadDocuments() {
  state.documents = await api("/documents");
  renderDocuments();
  const selected = state.documents.find((document) => document.id === state.selectedDocument);
  if (selected && isProcessing(selected)) setTimeout(() => renderDocumentDetail(false), 0);
  if (state.documents.some(isProcessing)) {
    clearTimeout(loadDocuments.timer);
    loadDocuments.timer = setTimeout(loadDocuments, 2000);
  }
}

function isProcessing(document) {
  return document.status === "pending" || document.status === "running";
}

function statusBadge(status) {
  return `<span class="status-${status}">${STATUS_LABELS[status] ?? status ?? "sin job"}</span>`;
}

function renderDocuments() {
  $("#doc-empty").hidden = state.documents.length > 0;
  $("#doc-list").innerHTML = state.documents
    .map((document) => `
      <li>
        <button class="item ${document.id === state.selectedDocument ? "is-active" : ""}" data-document="${document.id}">
          ${icon(document.kind)}
          <span class="item-body">
            <span class="item-name">${escapeHtml(document.name)}</span>
            <span class="small muted">${statusBadge(document.status)} · ${document.chunks} chunks · ${chunkingLabel(document.chunking)}</span>
          </span>
        </button>
      </li>`)
    .join("");
}

function renderOriginal(document, location) {
  if (document.kind === "image") return `<img src="${document.file_url}" alt="${escapeHtml(document.name)}">`;
  if (document.kind === "pdf") {
    const page = location?.page ? `#page=${location.page}` : "";
    return `<iframe src="${document.file_url}${page}" title="${escapeHtml(document.name)}"></iframe>`;
  }
  return '<pre id="original-text" class="muted">Cargando…</pre>';
}

async function fillOriginalText(document, location, renderMarkdown) {
  const target = $("#original-text");
  if (!target) return;
  const text = await fetch(document.file_url).then((response) => response.text());
  if (renderMarkdown && document.kind === "markdown" && window.marked) {
    target.outerHTML = `<div class="markdown">${window.marked.parse(text)}</div>`;
    return;
  }
  target.classList.remove("muted");
  if (location?.start === undefined) {
    target.textContent = text;
    return;
  }
  target.innerHTML = `${escapeHtml(text.slice(0, location.start))}<mark>${escapeHtml(text.slice(location.start, location.end))}</mark>${escapeHtml(text.slice(location.end))}`;
  target.querySelector("mark")?.scrollIntoView({ block: "center" });
}

function linkButtons(document, location) {
  const page = location?.page ? `#page=${location.page}` : "";
  return `
    <a class="secondary" href="${document.file_url}${page}" target="_blank" rel="noreferrer">${icon("external")} Abrir original</a>
    <a class="secondary" href="${document.storage_url}" target="_blank" rel="noreferrer">${icon("external")} Abrir en el storage</a>`;
}

async function renderDocumentDetail(resetChunking = true) {
  const container = $("#doc-detail");
  const document = await api(`/documents/${state.selectedDocument}`).catch(() => null);
  if (!document) {
    container.innerHTML = '<div class="empty muted">Elegí un documento.</div>';
    return;
  }
  if (resetChunking || !state.documentChunking) {
    state.documentChunking = document.chunking.strategy === "vision" ? null : { ...document.chunking };
  }
  const chunks = await api(`/documents/${document.id}/chunks`);
  container.innerHTML = `
    <div class="editor-head">
      <h2>${escapeHtml(document.name)}</h2>
      ${statusBadge(document.status)}
    </div>
    ${document.status === "failed" ? `<p class="status-failed">${escapeHtml(document.error)}</p>` : ""}
    <div class="actions">
      ${linkButtons(document)}
      <button class="danger" id="delete-document">${icon("trash")} Borrar</button>
    </div>
    <p class="muted small">Storage: ${escapeHtml(document.storage_uri)} · ${Math.round(document.size / 1024)} KB · ${escapeHtml(document.mime)}</p>
    <div class="original">${renderOriginal(document)}</div>
    <h3>Cortar de nuevo</h3>
    <div id="rechunk">${renderChunkingControls(state.documentChunking ?? {}, document.kind)}</div>
    ${document.kind === "image" ? "" : `<div class="actions"><button class="primary" id="reprocess">${icon("refresh")} Reprocesar con este corte</button></div>`}
    <div id="rechunk-preview"></div>
    <h3>Chunks guardados (${chunks.length})</h3>
    <div class="chunks">${chunks.length ? chunks.map(renderChunk).join("") : `<p class="muted">${isProcessing(document) ? "Procesando…" : "Sin chunks."}</p>`}</div>`;
  fillOriginalText(document, null, true);
  $("#delete-document").addEventListener("click", () => deleteDocument(document));
  if (document.kind === "image") return;
  bindRechunkControls(document);
  $("#reprocess").addEventListener("click", () => reprocessDocument(document.id));
}

function bindRechunkControls(document) {
  bindChunkingControls($("#rechunk"), () => state.documentChunking, (chunking, rerender) => {
    state.documentChunking = chunking;
    if (rerender) {
      $("#rechunk").innerHTML = renderChunkingControls(chunking, document.kind);
      bindRechunkControls(document);
    }
    refreshDocumentPreview(document.id);
  });
}

async function loadDocumentPreview(documentId) {
  const target = $("#rechunk-preview");
  if (!target) return;
  target.innerHTML = '<div class="skeleton"></div>';
  try {
    const query = encodeURIComponent(JSON.stringify(state.documentChunking));
    const preview = await api(`/documents/${documentId}/preview?chunking=${query}`);
    target.innerHTML = `<p class="muted small">Así quedaría (todavía no se guardó):</p>${renderStats(preview.chunks)}<div class="chunks">${preview.chunks.slice(0, 30).map(renderChunk).join("")}</div>`;
  } catch (error) {
    target.innerHTML = `<p class="status-failed">${escapeHtml(error.message)}</p>`;
  }
}

const refreshDocumentPreview = debounce(loadDocumentPreview, 250);

async function reprocessDocument(documentId) {
  await api(`/documents/${documentId}/reprocess`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chunking: state.documentChunking }),
  });
  toast("Reprocesando con el corte nuevo");
  await loadDocuments();
  renderDocumentDetail(false);
}

async function deleteDocument(document) {
  if (!confirm(`¿Borrar "${document.name}"? Se borra el archivo del storage y sus chunks. No se puede deshacer.`)) return;
  await api(`/documents/${document.id}`, { method: "DELETE" });
  state.selectedDocument = null;
  toast("Documento borrado");
  await loadDocuments();
  renderDocumentDetail();
}

async function search(event) {
  event.preventDefault();
  const query = $("#search-input").value.trim();
  if (!query) return;
  $("#results").innerHTML = '<div class="skeleton"></div><div class="skeleton"></div>';
  try {
    state.results = await api(`/search?q=${encodeURIComponent(query)}&limit=8`);
  } catch (error) {
    $("#results").innerHTML = `<p class="status-failed">${escapeHtml(error.message)}</p>`;
    return;
  }
  state.selectedResult = null;
  renderResults();
  if (state.results.length) selectResult(0);
}

function renderResults() {
  if (!state.results.length) {
    $("#results").innerHTML = '<div class="empty muted">Nada parecido. Probá con otras palabras.</div>';
    return;
  }
  $("#results").innerHTML = state.results
    .map((result, index) => `
      <button class="chunk result ${index === state.selectedResult ? "is-active" : ""}" data-result="${index}" style="--chunk-color:${CHUNK_COLORS[0][0]};--chunk-bg:var(--surface)">
        <div class="chunk-meta"><b>${escapeHtml(result.document)}</b><span>distancia ${result.distance}</span>${locationChips(result.location)}</div>
        <div class="chunk-text">${escapeHtml(result.text)}</div>
      </button>`)
    .join("");
}

function selectResult(index) {
  state.selectedResult = index;
  renderResults();
  const result = state.results[index];
  const document = { ...result, id: result.document_id, name: result.document, kind: result.kind === "image" ? "image" : kindOf(result.document, result.mime) };
  $("#result-preview").innerHTML = `
    <div class="editor-head"><h2>${escapeHtml(result.document)}</h2>${locationChips(result.location)}</div>
    <div class="actions">${linkButtons(document, result.location)}</div>
    <div class="original">${renderOriginal(document, result.location)}</div>`;
  fillOriginalText(document, result.location, false);
}

function showView(name) {
  document.querySelectorAll(".tab").forEach((tab) => tab.classList.toggle("is-active", tab.dataset.view === name));
  document.querySelectorAll(".view").forEach((view) => view.classList.toggle("is-active", view.id === `view-${name}`));
  if (name === "documents") loadDocuments();
  if (name === "search") $("#search-input").focus();
}

function bindEvents() {
  document.querySelectorAll(".tab").forEach((tab) => tab.addEventListener("click", () => showView(tab.dataset.view)));
  const dropzone = $("#dropzone");
  $("#file-input").addEventListener("change", (event) => addFiles(event.target.files));
  dropzone.addEventListener("dragover", (event) => {
    event.preventDefault();
    dropzone.classList.add("is-over");
  });
  dropzone.addEventListener("dragleave", () => dropzone.classList.remove("is-over"));
  dropzone.addEventListener("drop", (event) => {
    event.preventDefault();
    dropzone.classList.remove("is-over");
    addFiles(event.dataTransfer.files);
  });
  $("#file-list").addEventListener("click", (event) => {
    const remove = event.target.closest("[data-remove]");
    if (remove) {
      state.files = state.files.filter((item) => item.id !== remove.dataset.remove);
      if (state.selectedFile === remove.dataset.remove) state.selectedFile = state.files[0]?.id ?? null;
      renderFiles();
      renderEditor();
      return;
    }
    const row = event.target.closest("[data-file]");
    if (row) {
      state.selectedFile = row.dataset.file;
      renderFiles();
      renderEditor();
    }
  });
  $("#upload-all").addEventListener("click", uploadAll);
  $("#doc-list").addEventListener("click", (event) => {
    const row = event.target.closest("[data-document]");
    if (!row) return;
    state.selectedDocument = Number(row.dataset.document);
    renderDocuments();
    renderDocumentDetail();
  });
  $("#search-form").addEventListener("submit", search);
  $("#results").addEventListener("click", (event) => {
    const row = event.target.closest("[data-result]");
    if (row) selectResult(Number(row.dataset.result));
  });
}

async function start() {
  state.strategies = await api("/chunking/strategies");
  bindEvents();
  renderFiles();
}

start();
