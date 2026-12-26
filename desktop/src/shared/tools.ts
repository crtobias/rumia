export const TOOL_NAMES: Record<string, string> = {
  search: "buscó", grep: "buscó texto exacto", graph: "miró el grafo", list_files: "listó archivos", read_file: "leyó",
  write_file: "escribió", edit_file: "editó", save_file: "subió", describe_image: "describió una imagen", move: "movió",
  delete: "borró", guide: "leyó la guía", agenda_list: "miró la agenda", agenda_add: "agendó", agenda_update: "cambió la agenda",
  search_chunks: "buscó", read_document: "leyó", list_documents: "listó documentos", add_document: "agregó una nota",
  add_file: "subió un archivo", update_document: "editó una nota",
};

export const READING_TOOLS = new Set(["read_document", "read_file"]);
export const WRITING_TOOLS = new Set([
  "write_file", "edit_file", "save_file", "describe_image", "move", "delete", "add_document", "add_file", "reprocess_document",
]);
