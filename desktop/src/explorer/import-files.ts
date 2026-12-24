import { api, type UploadResult } from "../shared/api";

export type PickedFile = { file: File; path: string };
export type ImportProgress = { done: number; total: number; added: number; updated: number; unchanged: number; failed: number };

const READABLE_EXTENSIONS = new Set(["md", "markdown", "txt", "pdf"]);
const SKIPPED_FOLDERS = new Set(["node_modules", "dist", "build", "target", "__pycache__", "venv"]);
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const PARALLEL_UPLOADS = 4;

function extension(path: string) {
  const name = path.split("/").pop() ?? "";
  return name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
}

export function isImportable({ file, path }: PickedFile) {
  const folders = path.split("/").slice(0, -1);
  const hidden = folders.some((folder) => folder.startsWith(".") || SKIPPED_FOLDERS.has(folder));
  return !hidden && READABLE_EXTENSIONS.has(extension(path)) && file.size > 0 && file.size <= MAX_FILE_BYTES;
}

export function fromInput(files: FileList | null): PickedFile[] {
  return [...(files ?? [])].map((file) => ({ file, path: file.webkitRelativePath || file.name }));
}

function readEntries(reader: FileSystemDirectoryReader): Promise<FileSystemEntry[]> {
  return new Promise((resolve, reject) => reader.readEntries(resolve, reject));
}

function entryFile(entry: FileSystemFileEntry): Promise<File> {
  return new Promise((resolve, reject) => entry.file(resolve, reject));
}

async function walk(entry: FileSystemEntry): Promise<PickedFile[]> {
  if (entry.isFile) return [{ file: await entryFile(entry as FileSystemFileEntry), path: entry.fullPath.replace(/^\//, "") }];
  if (SKIPPED_FOLDERS.has(entry.name) || entry.name.startsWith(".")) return [];
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  const found: PickedFile[] = [];
  for (let batch = await readEntries(reader); batch.length; batch = await readEntries(reader)) {
    for (const child of batch) found.push(...(await walk(child)));
  }
  return found;
}

export async function fromDrop(items: DataTransferItemList): Promise<PickedFile[]> {
  const entries = [...items].map((item) => item.webkitGetAsEntry()).filter((entry): entry is FileSystemEntry => entry !== null);
  const found: PickedFile[] = [];
  for (const entry of entries) found.push(...(await walk(entry)));
  return found;
}

function count(progress: ImportProgress, result: UploadResult | null) {
  progress.done += 1;
  if (!result) progress.failed += 1;
  else if (result.status === "unchanged") progress.unchanged += 1;
  else if (result.status === "updated") progress.updated += 1;
  else progress.added += 1;
}

export async function importFiles(picked: PickedFile[], onProgress: (progress: ImportProgress) => void) {
  const files = picked.filter(isImportable);
  const progress: ImportProgress = { done: 0, total: files.length, added: 0, updated: 0, unchanged: 0, failed: 0 };
  onProgress({ ...progress });
  let next = 0;
  const uploadNext = async (): Promise<void> => {
    const item = files[next++];
    if (!item) return;
    count(progress, await api.upload(item.file, item.path).catch(() => null));
    onProgress({ ...progress });
    return uploadNext();
  };
  await Promise.all(Array.from({ length: PARALLEL_UPLOADS }, uploadNext));
  return { ...progress, skipped: picked.length - files.length };
}
