import type { DocumentSummary } from "../shared/api";

export type FolderNode = { path: string; name: string; folders: FolderNode[]; files: DocumentSummary[]; chunks: number; count: number };

function emptyFolder(path: string, name: string): FolderNode {
  return { path, name, folders: [], files: [], chunks: 0, count: 0 };
}

export function fileName(path: string) {
  return path.split("/").pop() ?? path;
}

export function buildTree(documents: DocumentSummary[], extraFolders: string[] = []): FolderNode {
  const root = emptyFolder("", "");
  const folders = new Map<string, FolderNode>([["", root]]);
  const folderFor = (parts: string[]): FolderNode => {
    const path = parts.join("/");
    const known = folders.get(path);
    if (known) return known;
    const parent = folderFor(parts.slice(0, -1));
    const created = emptyFolder(path, parts.at(-1)!);
    parent.folders.push(created);
    folders.set(path, created);
    return created;
  };
  extraFolders.forEach((path) => folderFor(path.split("/")));
  documents.forEach((document) => {
    const parts = document.name.split("/");
    const chain = parts.slice(0, -1).map((_, index) => folderFor(parts.slice(0, index + 1)));
    (chain.at(-1) ?? root).files.push(document);
    [root, ...chain].forEach((folder) => { folder.chunks += document.chunks; folder.count += 1; });
  });
  const sort = (folder: FolderNode) => {
    folder.folders.sort((a, b) => a.name.localeCompare(b.name));
    folder.files.sort((a, b) => fileName(a.name).localeCompare(fileName(b.name)));
    folder.folders.forEach(sort);
  };
  sort(root);
  return root;
}

export function ancestors(path: string): string[] {
  const parts = path.split("/").slice(0, -1);
  return parts.map((_, index) => parts.slice(0, index + 1).join("/"));
}
