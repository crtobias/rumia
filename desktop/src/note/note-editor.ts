import { api, type Chunk } from "../shared/api";
import { escapeHtml, toast } from "../shared/dom";

const REINDEX_POLL_MS = 1000;
const REINDEX_TIMEOUT_MS = 120000;

export const EDITABLE_KINDS = ["markdown", "texto"];

type EditorOptions = {
  documentId: number;
  oldChunks: Chunk[];
  onDone: () => void;
};

function oldChunksText(count: number): string {
  return count === 1 ? "borra el chunk viejo" : `borran los ${count} chunks viejos`;
}

function sameChunks(before: Chunk[], after: Chunk[]): boolean {
  return before.length === after.length && before.every((chunk, index) => chunk.id === after[index].id);
}

async function waitForNewChunks(documentId: number, before: Chunk[]): Promise<Chunk[] | null> {
  const deadline = performance.now() + REINDEX_TIMEOUT_MS;
  while (performance.now() < deadline) {
    await new Promise((resolve) => window.setTimeout(resolve, REINDEX_POLL_MS));
    const after = await api.chunks(documentId).catch(() => before);
    if (after.length && !sameChunks(before, after)) return after;
  }
  return null;
}

export async function openEditor(article: HTMLElement, options: EditorOptions) {
  const raw = await api.rawText(options.documentId).catch(() => null);
  if (!raw) {
    toast("No se pudo abrir la nota para editar");
    options.onDone();
    return;
  }
  article.innerHTML = `
    <div class="note-editor">
      <div class="note-editor-bar">
        <span class="hint">Editando · al guardar se ${oldChunksText(options.oldChunks.length)} y la nota se vuelve a cortar y embeber · ⌘S guarda, Esc cancela</span>
        <button class="pill-btn" data-action="cancel">Cancelar</button>
        <button class="pill-btn primary" data-action="save">Guardar y reindexar</button>
      </div>
      <textarea spellcheck="false" aria-label="Texto de la nota">${escapeHtml(raw.text)}</textarea>
    </div>`;
  const textarea = article.querySelector("textarea")!;
  const saveButton = article.querySelector<HTMLButtonElement>("[data-action=save]")!;
  textarea.focus();

  async function save() {
    if (textarea.value === raw!.text) return options.onDone();
    if (!textarea.value.trim()) return toast("La nota no puede quedar vacía");
    saveButton.disabled = true;
    saveButton.textContent = "Guardando…";
    const result = await api.saveText(options.documentId, textarea.value).catch((error: Error) => error);
    if (result instanceof Error) {
      saveButton.disabled = false;
      saveButton.textContent = "Guardar y reindexar";
      return toast(`No se guardó: ${result.message}`);
    }
    toast("Guardado. Cortando y embebiendo de nuevo…");
    options.onDone();
    const fresh = await waitForNewChunks(options.documentId, options.oldChunks);
    toast(fresh ? `Reindexada: ${fresh.length === 1 ? "1 chunk nuevo" : `${fresh.length} chunks nuevos`}` : "Sigue en la cola: se actualiza sola al terminar");
    options.onDone();
  }

  article.querySelector("[data-action=cancel]")!.addEventListener("click", () => options.onDone());
  saveButton.addEventListener("click", save);
  textarea.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key === "s") {
      event.preventDefault();
      save();
    }
    if (event.key === "Escape") options.onDone();
  });
}
