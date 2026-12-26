import hashlib
from collections import defaultdict

from src.modules.documents import repo
from src.modules.documents.service import digest, guess_mime
from src.modules.ingest import parser, pipeline
from src.platform import vault
from src.platform.db import connect

MAX_HASHED_BYTES = 50 * 1024 * 1024


def fingerprint(name: str, size: int, modified: int) -> str:
    if size > MAX_HASHED_BYTES:
        return hashlib.sha256(f"{size}-{modified}".encode()).hexdigest()
    return digest(vault.path_of(name).read_bytes())


def readable_fingerprints(files: dict[str, tuple[int, int]]) -> dict[str, str]:
    found = {}
    for name, (size, modified) in files.items():
        try:
            found[name] = fingerprint(name, size, modified)
        except OSError:
            continue
    return found


def needs_indexing(name: str) -> bool:
    return parser.file_kind(name, guess_mime(name, None)) != "other"


def queue(conn, document_id: int, name: str):
    if needs_indexing(name):
        repo.insert_job(conn, document_id)


def update_changed(conn, known: dict[str, dict], changed: dict, fingerprints: dict[str, str]) -> int:
    updated = 0
    for name, (size, modified) in changed.items():
        if name not in fingerprints:
            continue
        document = known[name]
        if document["content_hash"] != fingerprints[name]:
            repo.replace_content(conn, document["id"], guess_mime(name, None), size, fingerprints[name])
            queue(conn, document["id"], name)
            updated += 1
        repo.set_modified(conn, document["id"], modified)
    return updated


def add_or_rename(conn, new: dict, gone: list[dict], fingerprints: dict[str, str]) -> tuple[int, set[int]]:
    lost = defaultdict(list)
    for document in gone:
        lost[document["content_hash"]].append(document)
    added, renamed = 0, set()
    for name, (size, modified) in new.items():
        if name not in fingerprints:
            continue
        previous = lost[fingerprints[name]].pop() if lost[fingerprints[name]] else None
        if previous:
            document_id = previous["id"]
            repo.set_name(conn, document_id, name, name)
            renamed.add(document_id)
        else:
            mime = guess_mime(name, None)
            document_id = repo.insert_document(conn, name, mime, size, pipeline.chunking_for(name, mime, None), fingerprints[name])
            repo.set_storage_key(conn, document_id, name)
            added += 1
        repo.set_modified(conn, document_id, modified)
        queue(conn, document_id, name)
    return added, renamed


def synchronize() -> dict:
    with vault.lock:
        if not vault.root().is_dir():
            return {"added": 0, "updated": 0, "renamed": 0, "removed": 0}
        files = vault.scan()
        with connect() as conn:
            known = {document["name"]: document for document in repo.tracked_files(conn)}
            changed = {name: details for name, details in files.items()
                       if name in known and (known[name]["size"], known[name]["modified"]) != details}
            new = {name: details for name, details in files.items() if name not in known}
            gone = [document for name, document in known.items() if name not in files]
            fingerprints = readable_fingerprints({**changed, **new})
            updated = update_changed(conn, known, changed, fingerprints)
            added, renamed = add_or_rename(conn, new, gone, fingerprints)
            removed = [document["id"] for document in gone if document["id"] not in renamed]
            for document_id in removed:
                repo.delete_document(conn, document_id)
    return {"added": added, "updated": updated, "renamed": len(renamed), "removed": len(removed)}
