from src.modules.ingest import chunker, parser

VISION_CHUNKING = {"strategy": "vision"}
DEFAULT_BY_KIND = {"markdown": {"strategy": "markdown"}, "pdf": {"strategy": "paragraph"}}


def chunking_for(name: str, mime: str, chunking: dict | None) -> dict:
    kind = parser.file_kind(name, mime)
    if kind == "image":
        return VISION_CHUNKING
    return chunker.normalize(chunking or DEFAULT_BY_KIND.get(kind))


def document_title(name: str) -> str:
    return name.rsplit(".", 1)[0].replace("/", " › ")


def embedding_text(name: str, chunk: dict) -> str:
    heading = chunk.get("location", {}).get("heading")
    context = document_title(name) + (f" › {heading}" if heading else "")
    return f"{context}\n{chunk['text']}"


def build_chunks(name: str, mime: str, file: bytes, chunking: dict | None, description: str | None = None) -> list[dict]:
    kind = parser.file_kind(name, mime)
    if kind == "image":
        return [{"kind": "image", "text": f"Imagen {name}\n{description}", "location": {}}] if description else []
    if kind == "other":
        return []
    sections = parser.to_sections(name, file, mime)
    return [{"kind": "text", **chunk} for chunk in chunker.split(sections, chunking)]


def preview_chunks(name: str, mime: str, file: bytes, chunking: dict | None) -> list[dict]:
    if parser.file_kind(name, mime) == "image":
        return [{"kind": "image", "text": "La imagen la describe el modelo de visión o tu agente.", "location": {}}]
    return build_chunks(name, mime, file, chunking)
