import { api, type DocumentSummary } from "../shared/api";
import { toast } from "../shared/dom";
import { setState, state } from "../shared/store";
import { askText, confirmAction, openContextMenu, type MenuItem } from "./dialogs";
import { fileName } from "./document-tree";

const EMPTY_FOLDERS_KEY = "rumia.folders";
const NEW_NOTE_TITLE = "Sin título";
export const EDIT_REQUEST_EVENT = "rumia:edit-note";

export function emptyFolders(): string[] {
  try {
    return JSON.parse(localStorage.getItem(EMPTY_FOLDERS_KEY) ?? "[]");
  } catch {
    return [];
  }
}

function saveEmptyFolders(folders: string[]) {
  localStorage.setItem(EMPTY_FOLDERS_KEY, JSON.stringify([...new Set(folders)].sort()));
}

export function parentOf(path: string) {
  return path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
}

function joinPath(folder: string, name: string) {
  return folder ? `${folder}/${name}` : name;
}

function cleanSegment(name: string) {
  return name.replace(/[\\/]/g, "-").trim();
}

function documentNamed(name: string) {
  return state.map.documents.some((document) => document.name === name);
}

function freeNoteName(folder: string) {
  let index = 0;
  const candidate = () => joinPath(folder, `${NEW_NOTE_TITLE}${index ? ` ${index}` : ""}.md`);
  while (documentNamed(candidate())) index += 1;
  return candidate();
}

function failed(error: unknown) {
  toast(error instanceof Error ? error.message : "No se pudo");
}

export type TreeActions = ReturnType<typeof createTreeActions>;

function deleteWarning(document: DocumentSummary): string {
  const name = fileName(document.name);
  return state.vault?.managed
    ? `"${name}" sale de tu carpeta y va a .trash. Lo podés recuperar desde ahí.`
    : `Se borra "${name}" de Rumia con sus chunks. No se puede deshacer. El archivo original de tu carpeta no se toca.`;
}

export function createTreeActions(refresh: () => Promise<void>, openFolder: (path: string) => void) {
  async function newNote(folder: string) {
    const name = freeNoteName(folder);
    try {
      const created = await api.addText(name, `# ${fileName(name).replace(/\.md$/, "")}\n\n`);
      forgetEmptyFolder(folder);
      await refresh();
      openFolder(folder);
      setState({ openDocument: created.document_id, view: "note" });
      window.dispatchEvent(new CustomEvent(EDIT_REQUEST_EVENT, { detail: created.document_id }));
    } catch (error) {
      failed(error);
    }
  }

  async function newFolder(parent: string) {
    const name = await askText({ title: "Nueva carpeta", label: parent ? `Adentro de ${parent}` : "En la raíz", value: "", confirm: "Crear" });
    if (!name) return;
    const path = joinPath(parent, cleanSegment(name));
    saveEmptyFolders([...emptyFolders(), path]);
    openFolder(parent);
    openFolder(path);
    await refresh();
  }

  function forgetEmptyFolder(path: string) {
    saveEmptyFolders(emptyFolders().filter((folder) => folder !== path && !path.startsWith(folder + "/")));
  }

  async function renameDocument(document: DocumentSummary) {
    const current = fileName(document.name);
    const dot = current.lastIndexOf(".");
    const name = await askText({ title: "Renombrar nota", label: "Nombre", value: current, confirm: "Renombrar", selectUntil: dot > 0 ? dot : current.length });
    if (!name || name === current) return;
    await moveDocument(document, joinPath(parentOf(document.name), cleanSegment(name)));
  }

  async function askMoveDocument(document: DocumentSummary) {
    const folder = await askText({ title: "Mover nota", label: "Carpeta de destino (vacío = raíz)", value: parentOf(document.name), confirm: "Mover" });
    if (folder === null) return;
    await moveDocument(document, joinPath(folder.replace(/^\/+|\/+$/g, ""), fileName(document.name)));
  }

  async function moveDocument(document: DocumentSummary, target: string) {
    if (target === document.name) return;
    try {
      await api.renameDocument(document.id, target);
      forgetEmptyFolder(parentOf(target));
      openFolder(parentOf(target));
      await refresh();
    } catch (error) {
      failed(error);
    }
  }

  async function renameFolder(path: string) {
    const current = fileName(path);
    const name = await askText({ title: "Renombrar carpeta", label: "Nombre", value: current, confirm: "Renombrar" });
    if (!name || name === current) return;
    await moveFolder(path, joinPath(parentOf(path), cleanSegment(name)));
  }

  async function moveFolder(source: string, target: string) {
    if (source === target) return;
    try {
      const hasDocuments = state.map.documents.some((document) => document.name.startsWith(source + "/"));
      if (hasDocuments) await api.moveFolder(source, target);
      saveEmptyFolders(emptyFolders().map((folder) => folder === source || folder.startsWith(source + "/") ? target + folder.slice(source.length) : folder));
      openFolder(parentOf(target));
      openFolder(target);
      await refresh();
    } catch (error) {
      failed(error);
    }
  }

  async function dropInto(folder: string, dragged: { document?: number; folder?: string }) {
    if (dragged.document !== undefined) {
      const document = state.map.documents.find((item) => item.id === dragged.document);
      if (document) await moveDocument(document, joinPath(folder, fileName(document.name)));
    }
    if (dragged.folder !== undefined && dragged.folder !== folder && !folder.startsWith(dragged.folder + "/")) {
      await moveFolder(dragged.folder, joinPath(folder, fileName(dragged.folder)));
    }
  }

  async function deleteDocument(document: DocumentSummary) {
    const sure = await confirmAction("Borrar nota", deleteWarning(document), "Borrar");
    if (!sure) return;
    try {
      await api.deleteDocument(document.id);
      if (state.openDocument === document.id) setState({ openDocument: null });
      await refresh();
    } catch (error) {
      failed(error);
    }
  }

  function deleteEmptyFolder(path: string) {
    saveEmptyFolders(emptyFolders().filter((folder) => folder !== path && !folder.startsWith(path + "/")));
    refresh();
  }

  function folderMenu(x: number, y: number, path: string, isEmpty: boolean) {
    const items: MenuItem[] = [
      { label: "Nueva nota", run: () => newNote(path) },
      { label: "Nueva carpeta", run: () => newFolder(path) },
      "separator",
      { label: "Renombrar", run: () => renameFolder(path) },
    ];
    if (isEmpty) items.push({ label: "Borrar carpeta vacía", run: () => deleteEmptyFolder(path), danger: true });
    openContextMenu(x, y, items);
  }

  function documentMenu(x: number, y: number, document: DocumentSummary) {
    openContextMenu(x, y, [
      { label: "Abrir", run: () => setState({ openDocument: document.id, view: "note" }) },
      { label: "Nueva nota acá", run: () => newNote(parentOf(document.name)) },
      "separator",
      { label: "Renombrar", run: () => renameDocument(document) },
      { label: "Mover a…", run: () => askMoveDocument(document) },
      "separator",
      { label: "Borrar", run: () => deleteDocument(document), danger: true },
    ]);
  }

  function rootMenu(x: number, y: number) {
    openContextMenu(x, y, [
      { label: "Nueva nota", run: () => newNote("") },
      { label: "Nueva carpeta", run: () => newFolder("") },
    ]);
  }

  return { newNote, newFolder, dropInto, folderMenu, documentMenu, rootMenu };
}
