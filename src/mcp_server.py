import base64

from mcp.server.mcpserver import MCPServer

from src.modules.agenda import service as agenda
from src.modules.documents import service as documents
from src.modules.events import service as events
from src.modules.events.service import tracked
from src.modules.ingest.chunker import STRATEGIES
from src.modules.search import service as search
from src.modules.settings import service as settings
from src.platform.config import MCP_HOST, MCP_PORT

mcp = MCPServer("rumia")


@mcp.tool()
def search_chunks(query: str, limit: int | None = None) -> list[dict]:
    """Busca los fragmentos más parecidos a la consulta (menor distance = más parecido).
    Sin limit usa el recall que eligió la persona en la app (top-K y distancia máxima);
    si la app fuerza su recall, se ignora el limit. Cada fragmento trae su ubicación (página o título),
    open_url para abrir el original en ese lugar y storage_url para bajarlo del storage."""
    return search.traced_search("claude", "search_chunks", query, limit)


@mcp.tool()
@tracked("claude")
def agenda_list(start: str | None = None, end: str | None = None) -> list[dict]:
    """Lista las tareas y eventos de la agenda de la persona entre dos fechas (AAAA-MM-DD).
    Sin fechas devuelve los de hoy. Cada uno trae id, title, day, time (HH:MM o null) y done."""
    try:
        return agenda.items(start, end)
    except ValueError as error:
        return [{"error": str(error)}]


@mcp.tool()
@tracked("claude")
def agenda_add(title: str, day: str | None = None, time: str | None = None) -> dict:
    """Agrega una tarea o evento a la agenda. day es AAAA-MM-DD (por defecto hoy) y time HH:MM (opcional).
    Aparece al instante en los widgets Hoy y Calendario de la app."""
    try:
        return agenda.add(title, day, time, "claude")
    except ValueError as error:
        return {"error": str(error)}


@mcp.tool()
@tracked("claude")
def agenda_update(item_id: int, title: str | None = None, day: str | None = None, time: str | None = None, done: bool | None = None) -> dict:
    """Cambia una tarea o evento de la agenda: título, día, hora o si está hecha (done)."""
    values = {key: value for key, value in {"title": title, "day": day, "time": time, "done": done}.items() if value is not None}
    try:
        return agenda.change(item_id, values) or {"error": "No existe"}
    except ValueError as error:
        return {"error": str(error)}


@mcp.tool()
@tracked("claude")
def list_chunking_strategies() -> dict:
    """Lista las formas de cortar documentos (chunking) con sus parámetros: [valor por defecto, mínimo, máximo]."""
    return STRATEGIES


@mcp.tool()
@tracked("claude")
def add_document(name: str, text: str, chunking: dict | None = None) -> dict:
    """Carga un texto como documento nuevo (usá .md en el nombre para markdown).
    chunking ejemplo: {"strategy": "markdown", "level": 2}. Un worker lo procesa en segundo plano."""
    return documents.upload(name, text.encode(), None, chunking)


@mcp.tool()
@tracked("claude")
def add_file(name: str, content_base64: str, mime: str = "", chunking: dict | None = None) -> dict:
    """Sube un archivo (pdf, md, txt, json, imagen...) en base64. Se guarda en el storage (S3) y se indexa.
    Las imágenes las describe un modelo de visión local."""
    return documents.upload(name, base64.b64decode(content_base64), mime or None, chunking)


@mcp.tool()
@tracked("claude")
def update_document(document_id: int, text: str) -> dict:
    """Reemplaza el texto completo de una nota (markdown o texto). Se borran sus chunks viejos
    y un worker la vuelve a cortar y embeber."""
    try:
        return documents.update_text(document_id, text) or {"error": "Documento no encontrado"}
    except ValueError as error:
        return {"error": str(error)}


@mcp.tool()
@tracked("claude")
def preview_chunking(document_id: int, chunking: dict) -> dict:
    """Muestra cómo quedaría cortado un documento con otro chunking, sin guardar nada."""
    return documents.preview_document(document_id, chunking) or {"error": "Documento no encontrado"}


@mcp.tool()
@tracked("claude")
def reprocess_document(document_id: int, chunking: dict | None = None) -> dict:
    """Vuelve a cortar e indexar un documento, opcionalmente con otro chunking."""
    return documents.reprocess(document_id, chunking) or {"error": "Documento no encontrado"}


@mcp.tool()
@tracked("claude")
def rename_document(document_id: int, new_name: str) -> dict:
    """Renombra o mueve una nota: new_name es la ruta completa ("IaMind/ideas/Nueva idea.md"). Se reindexa sola."""
    return documents.rename(document_id, new_name) or {"error": "Documento no encontrado"}


@mcp.tool()
@tracked("claude")
def move_folder(source: str, target: str) -> dict:
    """Mueve o renombra una carpeta con todas sus notas ("IaMind/ideas" -> "IaMind/archivo/ideas")."""
    return documents.move_folder(source, target)


@mcp.tool()
@tracked("claude")
def read_document(document_id: int, max_chars: int = 20000) -> dict:
    """Lee el texto completo de un documento (o la descripción si es imagen) con sus links al original."""
    return documents.read_text(document_id, max_chars) or {"error": "Documento no encontrado"}


@mcp.tool()
@tracked("claude")
def list_documents(folder: str | None = None, name_contains: str | None = None, limit: int = 200) -> dict:
    """Lista documentos (id, name con su ruta, chunks, status), de a lo sumo limit.
    folder filtra por carpeta ("IaMind/proyectos") y name_contains por parte del nombre.
    Para buscar por contenido usá search_chunks; para leer uno, read_document."""
    matches = [summary(document) for document in documents.list_documents() if wanted(document["name"], folder, name_contains)]
    return {"total": len(matches), "documents": matches[: max(1, min(limit, 1000))]}


def wanted(name: str, folder: str | None, name_contains: str | None) -> bool:
    if folder and not name.lower().startswith(folder.strip("/").lower() + "/"):
        return False
    return not name_contains or name_contains.lower() in name.lower()


def summary(document: dict) -> dict:
    return {key: document[key] for key in ("id", "name", "chunks", "status")}


if __name__ == "__main__":
    events.ensure_table()
    settings.ensure_table()
    agenda.ensure_table()
    mcp.run("streamable-http", host=MCP_HOST, port=MCP_PORT)
