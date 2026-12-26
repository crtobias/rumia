export const API_URL_STORAGE_KEY = "rumia.apiUrl";
export const DEFAULT_API_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? "http://localhost:8000";
export const LOCAL_API_URL = localStorage.getItem("rumia.localApi") || DEFAULT_API_URL;
export const LOCAL_MCP_URL = localStorage.getItem("rumia.localMcp");
export const API_URL = (localStorage.getItem(API_URL_STORAGE_KEY) || LOCAL_API_URL).replace(/\/$/, "");

export type DocumentSummary = { id: number; name: string; mime: string; chunks: number; status?: string; kind?: string };
export type MapChunk = { id: number; document_id: number; position: number; preview: string; xyz: [number, number, number] };
export type DocumentLink = { source: number; target: number; similarity: number; kind?: "link" | "similar" };
export type RagMap = { version?: string; dims?: number; documents: DocumentSummary[]; chunks: MapChunk[]; links: DocumentLink[] };
export type Recall = { top_k: number; max_distance: number | null; override_agent: boolean; max_top_k: number };
export type ModelInfo = { role: string; model: string; url: string; installed: boolean | null };
export type Models = { embeddings: ModelInfo; vision: ModelInfo };
export type MapVersion = { version: string; pending: number; without_vector?: number };
export type SetupStep = { id: string; label: string; state: "waiting" | "working" | "done" | "failed" | "cancelled"; done: number; total: number };
export type ModelSetup = { model: string; installed: boolean; download_mb: number | null };
export type SetupStatus = {
  managed: boolean; completed: boolean; semantic: boolean; vision: boolean;
  hardware: { system: string; ram_gb: number; free_disk_gb: number; accelerator: string; enough_for_embeddings: boolean; enough_for_vision: boolean; minimums: Minimums };
  ollama: { state: "running" | "installed" | "missing"; version: string | null; outdated: string | null; download_mb: number | null };
  models: { embeddings: ModelSetup; vision: ModelSetup };
  mcp_url: string; installing: boolean; steps: SetupStep[]; error: string | null;
};
export type Minimums = { embeddings_ram_gb: number; vision_ram_gb: number; vision_ram_without_graphics_gb: number; vision_video_memory_gb: number };
export type Vault = { managed: boolean; path: string; available: boolean; guide: string };
export type AgendaItem = { id: number; title: string; day: string; time: string | null; done: boolean; created_by: string };
export type UploadResult = { document_id: number; status: "pending" | "updated" | "unchanged" };
export type Chunk = { id: number; position: number; kind: string; text: string; location: Record<string, unknown> };
export type SimilarChunk = { id: number; document_id: number; document: string; position: number; text: string; distance: number };
export type SearchHit = { id: number; document_id: number; document: string; text: string; distance: number };
export type RagEvent = {
  id: number; source: string; tool: string; args: Record<string, unknown>; summary: string;
  chunk_ids: number[]; scores: number[]; duration_ms: number; created_at: string;
  query_xyz: [number, number, number] | null;
};

async function errorDetail(response: Response, path: string): Promise<string> {
  const body = await response.json().catch(() => null);
  return typeof body?.detail === "string" ? body.detail : `${response.status} ${path}`;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, init);
  if (!response.ok) throw new Error(await errorDetail(response, path));
  return response.status === 204 ? (undefined as T) : response.json();
}

export const api = {
  map: () => request<RagMap>("/map"),
  mapVersion: () => request<MapVersion>("/map/version"),
  documents: () => request<DocumentSummary[]>("/documents"),
  chunks: (documentId: number) => request<Chunk[]>(`/documents/${documentId}/chunks`),
  similar: (documentId: number) => request<SimilarChunk[]>(`/documents/${documentId}/similar?limit=6`),
  search: (query: string) => request<SearchHit[]>(`/search?q=${encodeURIComponent(query)}`),
  recall: () => request<Recall>("/settings/recall"),
  setup: () => request<SetupStatus>("/setup"),
  chooseSetup: (choice: { semantic: boolean; vision: boolean }) => request<SetupStatus>("/setup", {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(choice),
  }),
  models: () => request<Models>("/settings/models"),
  rawText: (documentId: number) => request<{ text: string }>(`/documents/${documentId}/raw`),
  saveText: (documentId: number, text: string) => request<UploadResult>(`/documents/${documentId}/text`, {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }),
  }),
  saveRecall: (values: Partial<Recall>) => request<Recall>("/settings/recall", {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values),
  }),
  events: () => request<RagEvent[]>("/events?limit=40"),
  findDocument: (name: string) => request<{ id: number; name: string }>(`/documents/find?name=${encodeURIComponent(name)}`),
  addText: (name: string, text: string) => request<UploadResult>("/documents/text", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, text }),
  }),
  agenda: (start: string, end = start) => request<AgendaItem[]>(`/agenda?start=${start}&end=${end}`),
  addAgenda: (item: { title: string; day: string; time: string | null }) => request<AgendaItem>("/agenda", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(item),
  }),
  changeAgenda: (id: number, values: Partial<AgendaItem>) => request<AgendaItem>(`/agenda/${id}`, {
    method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values),
  }),
  renameDocument: (id: number, name: string) => request<{ document_id: number; name: string }>(`/documents/${id}`, {
    method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }),
  }),
  moveFolder: (source: string, target: string) => request<{ moved: number; folder: string }>("/folders/move", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ source, target }),
  }),
  deleteDocument: (id: number) => request<void>(`/documents/${id}`, { method: "DELETE" }),
  deleteAgenda: (id: number) => request<void>(`/agenda/${id}`, { method: "DELETE" }),
  upload: (file: File, path = file.name) => {
    const form = new FormData();
    form.append("file", file);
    form.append("path", path);
    return request<UploadResult>("/documents", { method: "POST", body: form });
  },
  vault: () => request<Vault>("/vault"),
  changeVault: (path: string) => request<Vault>("/vault", {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path }),
  }),
  openVault: () => request<void>("/vault/open", { method: "POST" }),
  guide: () => request<{ name: string; text: string }>("/guide"),
  fileUrl: (documentId: number) => `${API_URL}/documents/${documentId}/file`,
  eventStream: (after: number) => new EventSource(`${API_URL}/events/stream?after=${after}`),
};
