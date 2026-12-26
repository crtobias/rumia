import re

from src.modules.documents import repo, service
from src.modules.ingest import parser
from src.platform import storage, vault
from src.platform.db import connect

DEFAULT_LINES = 400
MAX_LINE_CHARS = 2000
MAX_MATCHES = 200
MAX_SEARCHED_BYTES = 2 * 1024 * 1024


class NotFound(ValueError):
    pass


def find(path: str) -> dict:
    name = service.clean_name(path)
    with connect() as conn:
        found = repo.find_by_name(conn, name)
    if not found or not storage.exists(found["storage_key"]):
        raise NotFound(f"No existe {name}. Buscala con list_files o search.")
    return service.get_document(found["id"])


def exists(path: str) -> bool:
    try:
        return bool(find(path))
    except NotFound:
        return False


def text_of(document: dict) -> str:
    if document["kind"] in service.EDITABLE_KINDS:
        file = storage.get(document["storage_key"])
        if parser.is_binary(file):
            raise ValueError(f"{document['name']} no es un archivo de texto")
        return file.decode("utf-8", errors="replace")
    if document["kind"] == "pdf":
        sections = parser.to_sections(document["name"], storage.get(document["storage_key"]), document["mime"])
        return "\n\n".join(f"[página {section['page']}]\n{section['text']}" for section in sections)
    raise ValueError(f"{document['name']} no es un archivo de texto")


def read(document: dict, offset: int, limit: int) -> dict:
    lines = text_of(document).splitlines()
    first = max(1, offset)
    shown = lines[first - 1:first - 1 + max(1, limit)]
    last = first - 1 + len(shown)
    result = {"path": document["name"], "text": "\n".join(shown), "lines": f"{first}-{last} de {len(lines)}"}
    if last < len(lines):
        result["next_offset"] = last + 1
    return result


def write(path: str, text: str, append: bool) -> dict:
    name = service.clean_name(path)
    with vault.lock:
        if append and exists(name):
            previous = text_of(find(name))
            text = previous + ("" if not previous or previous.endswith("\n") else "\n") + text
        return saved(service.upload(name, text.encode()), name)


def edit(path: str, old_text: str, new_text: str, replace_all: bool) -> dict:
    with vault.lock:
        return replace_text(path, old_text, new_text, replace_all)


def replace_text(path: str, old_text: str, new_text: str, replace_all: bool) -> dict:
    document = find(path)
    if document["kind"] not in service.EDITABLE_KINDS:
        raise ValueError(f"{document['name']} no se puede editar como texto")
    text = text_of(document)
    times = text.count(old_text) if old_text else 0
    if times == 0:
        raise ValueError("old_text no está en el archivo. Leelo de nuevo y copialo exacto.")
    if times > 1 and not replace_all:
        raise ValueError(f"old_text aparece {times} veces. Sumá más contexto o usá replace_all.")
    return {**saved(service.upload(document["name"], text.replace(old_text, new_text).encode()), document["name"]), "replaced": times}


def save(path: str, content: bytes, description: str | None) -> dict:
    name = service.clean_name(path)
    result = service.upload(name, content)
    if description:
        service.describe(result["document_id"], description)
    return saved(result, name)


def saved(result: dict, name: str) -> dict:
    return {"path": name, "status": {"pending": "created"}.get(result["status"], result["status"])}


def is_folder(name: str) -> bool:
    with connect() as conn:
        return bool(repo.names_under(conn, name))


def move(source: str, target: str) -> dict:
    origin = service.clean_name(source)
    if not exists(origin) and is_folder(origin):
        return service.move_folder(origin, target)
    return {"path": service.rename(find(origin)["id"], target)["name"], "status": "moved"}


def delete(path: str) -> dict:
    document = find(path)
    service.delete(document["id"])
    return {"path": document["name"], "status": "deleted"}


def in_folder(name: str, folder: str | None) -> bool:
    return not folder or name.lower().startswith(folder.strip("/").lower() + "/")


def grep(pattern: str, folder: str | None, limit: int) -> dict:
    try:
        wanted = re.compile(pattern, re.IGNORECASE)
    except re.error:
        wanted = re.compile(re.escape(pattern), re.IGNORECASE)
    limit = max(1, min(limit, MAX_MATCHES))
    matches = []
    with connect() as conn:
        documents = sorted(repo.list_documents(conn), key=lambda document: document["name"])
    for document in documents:
        searchable = parser.file_kind(document["name"], document["mime"]) in service.EDITABLE_KINDS and document["size"] <= MAX_SEARCHED_BYTES
        if not searchable or not in_folder(document["name"], folder):
            continue
        matches += matching_lines(document, wanted, limit - len(matches))
        if len(matches) >= limit:
            return {"matches": matches, "truncated": True}
    return {"matches": matches, "truncated": False}


def matching_lines(document: dict, wanted: re.Pattern, limit: int) -> list[str]:
    try:
        file = storage.get(document["storage_key"])
    except OSError:
        return []
    if parser.is_binary(file):
        return []
    lines = enumerate(file.decode("utf-8", errors="replace").splitlines(), start=1)
    return [f"{document['name']}:{number}: {line.strip()[:240]}" for number, line in lines if wanted.search(line[:MAX_LINE_CHARS])][:limit]


def listing(folder: str | None, name_contains: str | None, undescribed_images: bool, limit: int) -> dict:
    documents = service.undescribed_images() if undescribed_images else service.list_documents()
    names = sorted(document["name"] for document in documents if in_folder(document["name"], folder)
                   and (not name_contains or name_contains.lower() in document["name"].lower()))
    limit = max(1, min(limit, 1000))
    if len(names) > limit and not name_contains and not undescribed_images:
        return {"total": len(names), "folders": subfolders(names, folder), "files": direct_files(names, folder)[:limit]}
    return {"total": len(names), "files": names[:limit]}


def relative(name: str, folder: str | None) -> str:
    return name[len(folder.strip("/")) + 1:] if folder else name


def subfolders(names: list[str], folder: str | None) -> dict[str, int]:
    counts: dict[str, int] = {}
    for name in names:
        head, slash, _ = relative(name, folder).partition("/")
        if slash:
            counts[head] = counts.get(head, 0) + 1
    return counts


def direct_files(names: list[str], folder: str | None) -> list[str]:
    return [name for name in names if "/" not in relative(name, folder)]
