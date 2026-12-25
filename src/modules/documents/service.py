import hashlib
import mimetypes

from src.modules.documents import repo
from src.modules.ingest import parser, pipeline
from src.platform import storage
from src.platform.db import connect
from src.platform.links import document_links

TEXT_MIME = "text/plain"


def guess_mime(name: str, mime: str | None) -> str:
    if mime and mime != "application/octet-stream":
        return mime
    return mimetypes.guess_type(name)[0] or TEXT_MIME


def ensure_columns():
    with connect() as conn:
        repo.ensure_columns(conn)


def clean_name(name: str) -> str:
    parts = [part for part in name.replace("\\", "/").split("/") if part not in ("", ".", "..")]
    if not parts:
        raise ValueError("El archivo no tiene nombre")
    return "/".join(parts)


def upload(name: str, file: bytes, mime: str | None = None, chunking: dict | None = None) -> dict:
    name = clean_name(name)
    mime = guess_mime(name, mime)
    content_hash = hashlib.sha256(file).hexdigest()
    with connect() as conn:
        existing = repo.find_by_name(conn, name)
        if existing and existing["content_hash"] == content_hash:
            return {"document_id": existing["id"], "status": "unchanged", "chunking": existing["chunking"],
                    **document_links(existing["id"], existing["storage_key"])}
        if existing:
            storage.put(existing["storage_key"], file, mime)
            repo.replace_content(conn, existing["id"], mime, len(file), content_hash)
            job_id = repo.insert_job(conn, existing["id"])
            return {"document_id": existing["id"], "job_id": job_id, "status": "updated",
                    "chunking": existing["chunking"], **document_links(existing["id"], existing["storage_key"])}
        chunking = pipeline.chunking_for(name, mime, chunking)
        document_id = repo.insert_document(conn, name, mime, len(file), chunking, content_hash)
        storage_key = f"{document_id}/{name}"
        storage.put(storage_key, file, mime)
        repo.set_storage_key(conn, document_id, storage_key)
        job_id = repo.insert_job(conn, document_id)
    return {"document_id": document_id, "job_id": job_id, "status": "pending", "chunking": chunking,
            **document_links(document_id, storage_key)}


EDITABLE_KINDS = ("markdown", "text")


def raw_text(document_id: int) -> dict | None:
    document = get_document(document_id)
    if not document:
        return None
    if document["kind"] not in EDITABLE_KINDS:
        raise ValueError("Solo se pueden editar notas de texto o markdown")
    return {"document_id": document_id, "name": document["name"],
            "text": storage.get(document["storage_key"]).decode("utf-8", errors="replace")}


def update_text(document_id: int, text: str) -> dict | None:
    document = get_document(document_id)
    if not document:
        return None
    if document["kind"] not in EDITABLE_KINDS:
        raise ValueError("Solo se pueden editar notas de texto o markdown")
    if not text.strip():
        raise ValueError("La nota no puede quedar vacía")
    return upload(document["name"], text.encode(), document["mime"])


def reprocess_all() -> int:
    with connect() as conn:
        documents = repo.list_documents(conn)
        for document in documents:
            repo.insert_job(conn, document["id"])
    return len(documents)


def reprocess(document_id: int, chunking: dict | None = None) -> dict | None:
    with connect() as conn:
        document = repo.get_document(conn, document_id)
        if not document:
            return None
        if chunking:
            chunking = pipeline.chunking_for(document["name"], document["mime"], chunking)
            repo.set_chunking(conn, document_id, chunking)
        job_id = repo.insert_job(conn, document_id)
    return {"document_id": document_id, "job_id": job_id, "status": "pending",
            "chunking": chunking or document["chunking"]}


def delete(document_id: int) -> bool:
    with connect() as conn:
        deleted = repo.delete_document(conn, document_id)
    if deleted and deleted["storage_key"]:
        storage.remove(deleted["storage_key"])
    return deleted is not None


def rename(document_id: int, new_name: str) -> dict | None:
    new_name = clean_name(new_name)
    with connect() as conn:
        document = repo.get_document(conn, document_id)
        if not document:
            return None
        if document["name"] == new_name:
            return {"document_id": document_id, "name": new_name}
        taken = repo.find_by_name(conn, new_name)
        if taken:
            raise ValueError(f"Ya hay un documento llamado {new_name}")
        repo.set_name(conn, document_id, new_name)
        repo.insert_job(conn, document_id)
    return {"document_id": document_id, "name": new_name}


def move_folder(old_folder: str, new_folder: str) -> dict:
    old_folder, new_folder = clean_name(old_folder), clean_name(new_folder)
    if new_folder == old_folder or new_folder.startswith(old_folder + "/"):
        raise ValueError("No se puede mover una carpeta adentro de sí misma")
    with connect() as conn:
        moving = repo.names_under(conn, old_folder)
        renamed = [(item["id"], new_folder + item["name"][len(old_folder):]) for item in moving]
        clashes = [name for _, name in renamed if repo.find_by_name(conn, name)]
        if clashes:
            raise ValueError(f"Ya existe {clashes[0]}")
        for document_id, name in renamed:
            repo.set_name(conn, document_id, name)
            repo.insert_job(conn, document_id)
    return {"moved": len(renamed), "folder": new_folder}


def with_links(document: dict) -> dict:
    return {**document, "kind": parser.file_kind(document["name"], document["mime"]),
            **document_links(document["id"], document["storage_key"])}


def get_document(document_id: int) -> dict | None:
    with connect() as conn:
        document = repo.get_document(conn, document_id)
    return with_links(document) if document else None


def find_by_name(name: str) -> dict | None:
    with connect() as conn:
        found = repo.find_by_name(conn, name)
    return {"id": found["id"], "name": name} if found else None


def list_documents() -> list[dict]:
    with connect() as conn:
        return [with_links(document) for document in repo.list_documents(conn)]


def read_file(document_id: int) -> dict | None:
    with connect() as conn:
        document = repo.get_document(conn, document_id)
    if not document:
        return None
    return {"name": document["name"], "mime": document["mime"], "file": storage.get(document["storage_key"])}


def read_text(document_id: int, max_chars: int = 20000) -> dict | None:
    document = get_document(document_id)
    if not document:
        return None
    if document["kind"] == "image":
        text = "\n".join(chunk["text"] for chunk in list_chunks(document_id))
    else:
        sections = parser.to_sections(document["name"], storage.get(document["storage_key"]), document["mime"])
        text = "\n\n".join(section["text"] for section in sections)
    chunk_ids = [chunk["id"] for chunk in list_chunks(document_id)]
    return {**document, "text": text[:max_chars], "truncated": len(text) > max_chars, "chunk_ids": chunk_ids}


def preview(name: str, file: bytes, mime: str | None, chunking: dict | None) -> dict:
    mime = guess_mime(name, mime)
    chunking = pipeline.chunking_for(name, mime, chunking)
    chunks = pipeline.preview_chunks(name, mime, file, chunking)
    return {"chunking": chunking, "kind": parser.file_kind(name, mime), "total": len(chunks), "chunks": chunks}


def preview_document(document_id: int, chunking: dict | None) -> dict | None:
    found = read_file(document_id)
    if not found:
        return None
    return preview(found["name"], found["file"], found["mime"], chunking)


def list_chunks(document_id: int) -> list[dict]:
    with connect() as conn:
        return repo.list_chunks(conn, document_id)


def list_jobs() -> list[dict]:
    with connect() as conn:
        return repo.list_jobs(conn)
