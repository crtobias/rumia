import base64
import binascii
from functools import wraps

from mcp.server.mcpserver import Image, MCPServer

from src.modules.agenda import service as agenda
from src.modules.documents import files
from src.modules.documents import service as documents
from src.modules.events import service as events
from src.modules.events.service import tracked
from src.modules.guide import service as guide_service
from src.modules.map import service as map_service
from src.modules.search import service as search_service
from src.modules.settings import service as settings
from src.platform import storage, vault
from src.platform.config import MCP_HOST, MCP_PORT

MAX_RESULT_CHARS = 600
MAX_IMAGE_BYTES = 5 * 1024 * 1024
IMAGE_FORMATS = {"image/png": "png", "image/jpeg": "jpeg", "image/webp": "webp", "image/gif": "gif"}


def instructions() -> str:
    folder = f"\n\nCarpeta en esta compu: `{vault.root()}`" if vault.is_active() else ""
    return guide_service.read() + folder


mcp = MCPServer("rumia", instructions=instructions())


def tool(action):
    @wraps(action)
    def safe(**kwargs):
        try:
            return action(**kwargs)
        except (ValueError, OSError) as error:
            return {"error": str(error)}
    return mcp.tool()(tracked("claude")(safe))


@tool
def guide() -> str:
    """Guía corta de cómo usar Rumia. Leela una vez si no la recibiste al conectarte."""
    return instructions()


@mcp.tool()
def search(query: str, limit: int | None = None) -> list[dict]:
    """Busca por significado (vectores). Sin modelo local, busca por palabras. Cada resultado es un recorte: seguí con read_file. Menor distance = más parecido."""
    return [brief(row) for row in search_service.traced_search("claude", "search", query, limit)]


def brief(row: dict) -> dict:
    text = row["text"] if len(row["text"]) <= MAX_RESULT_CHARS else row["text"][:MAX_RESULT_CHARS] + "…"
    place = {key: value for key, value in (row["location"] or {}).items() if key in ("heading", "page")}
    return {"path": row["document"], "text": text, "distance": float(row["distance"]), **place}


@tool
def graph(path: str, limit: int = 6) -> dict:
    """Vecinos de una nota: linked (links [[...]] en los dos sentidos) y similar (parecidas por significado)."""
    document = files.find(path)
    nearest = {}
    for chunk in map_service.similar(document["id"], limit * 4):
        nearest.setdefault(chunk["document"], float(chunk["distance"]))
    return {"path": document["name"], "linked": map_service.linked(document["id"]), "similar": dict(list(nearest.items())[:limit])}


@tool
def grep(pattern: str, folder: str | None = None, limit: int = 50) -> dict:
    """Busca texto exacto o una regex, sin distinguir mayúsculas. Devuelve ruta:línea: texto."""
    return files.grep(pattern, folder, limit)


@tool
def list_files(folder: str | None = None, name_contains: str | None = None, undescribed_images: bool = False, limit: int = 100) -> dict:
    """Lista archivos. Si hay más que limit, resume por subcarpeta. undescribed_images: solo imágenes sin describir."""
    return files.listing(folder, name_contains, undescribed_images, limit)


@tool
def read_file(path: str, offset: int = 1, limit: int = files.DEFAULT_LINES):
    """Lee un archivo por líneas. Si es una imagen, la devuelve para que la veas."""
    document = files.find(path)
    if document["kind"] != "image":
        return files.read(document, offset, limit)
    if document["mime"] not in IMAGE_FORMATS or document["size"] > MAX_IMAGE_BYTES:
        return {"path": document["name"], "error": "Imagen muy pesada o de un formato que no se puede mostrar", "description": document["description"]}
    return Image(data=storage.get(document["storage_key"]), format=IMAGE_FORMATS[document["mime"]])


@tool
def write_file(path: str, text: str, append: bool = False) -> dict:
    """Crea o reemplaza una nota, un script o cualquier archivo de texto. append suma al final."""
    return files.write(path, text, append)


@tool
def edit_file(path: str, old_text: str, new_text: str, replace_all: bool = False) -> dict:
    """Cambia una parte exacta de un archivo sin reescribirlo entero."""
    return files.edit(path, old_text, new_text, replace_all)


@tool
def save_file(path: str, content_base64: str, description: str | None = None) -> dict:
    """Guarda un archivo binario (imagen, PDF...). Si es imagen, sumá description para que aparezca en search."""
    try:
        content = base64.b64decode(content_base64, validate=True)
    except binascii.Error:
        raise ValueError("content_base64 no es base64 válido")
    return files.save(path, content, description)


@tool
def describe_image(path: str, description: str) -> dict:
    """Guarda qué muestra una imagen (y su texto, si tiene) para poder buscarla."""
    return documents.describe(files.find(path)["id"], description)


@tool
def move(source: str, target: str) -> dict:
    """Mueve o renombra un archivo o una carpeta entera."""
    return files.move(source, target)


@tool
def delete(path: str) -> dict:
    """Borra un archivo. En la app va a .trash y se puede recuperar."""
    return files.delete(path)


@tool
def agenda_list(start: str | None = None, end: str | None = None) -> list[dict]:
    """Tareas y eventos entre dos fechas (AAAA-MM-DD). Sin fechas, los de hoy."""
    return agenda.items(start, end)


@tool
def agenda_add(title: str, day: str | None = None, time: str | None = None) -> dict:
    """Agrega una tarea o evento. day AAAA-MM-DD (por defecto hoy), time HH:MM."""
    return agenda.add(title, day, time, "claude")


@tool
def agenda_update(item_id: int, title: str | None = None, day: str | None = None, time: str | None = None, done: bool | None = None) -> dict:
    """Cambia título, día, hora o si está hecha."""
    values = {key: value for key, value in {"title": title, "day": day, "time": time, "done": done}.items() if value is not None}
    return agenda.change(item_id, values) or {"error": "No existe"}


if __name__ == "__main__":
    events.ensure_table()
    documents.ensure_columns()
    settings.ensure_table()
    agenda.ensure_table()
    mcp.run("streamable-http", host=MCP_HOST, port=MCP_PORT)
