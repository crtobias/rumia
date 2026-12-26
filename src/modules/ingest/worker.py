import sys
import time

import httpx

from src.modules.ingest import pipeline, repo
from src.modules.setup.service import wants_vectors, wants_vision
from src.platform import storage, vision
from src.platform.config import DATA_DIR
from src.platform.db import connect
from src.platform.embeddings import embed_documents

VECTOR_BATCH = 8
IDLE_SECONDS = 2
RETRY_SECONDS = 5


def embed_or_postpone(texts: list[str]) -> list[list[float] | None]:
    if DATA_DIR or not texts or not wants_vectors():
        return [None] * len(texts)
    try:
        return embed_documents(texts)
    except httpx.HTTPError:
        return [None] * len(texts)


def fill_missing_vectors() -> int:
    if not wants_vectors():
        return 0
    with connect() as conn:
        waiting = repo.chunks_without_vector(conn, VECTOR_BATCH)
        if waiting:
            vectors = embed_documents([pipeline.embedding_text(chunk["name"], chunk) for chunk in waiting])
            for chunk, vector in zip(waiting, vectors):
                repo.set_vector(conn, chunk["id"], vector)
    return len(waiting)


def idle():
    try:
        if not fill_missing_vectors():
            time.sleep(IDLE_SECONDS)
    except httpx.HTTPError:
        time.sleep(RETRY_SECONDS)


def describe_image(document_id: int, document: dict, file: bytes) -> str | None:
    readable = document["mime"].startswith("image/") and document["mime"] != "image/svg+xml"
    if document["description"] or not readable or not wants_vision():
        return document["description"]
    description = vision.describe(file, document["mime"])
    with connect() as conn:
        repo.set_description(conn, document_id, description)
    return description


def process(document_id: int) -> int:
    with connect() as conn:
        document = repo.get_document(conn, document_id)
    file = storage.get(document["storage_key"])
    description = describe_image(document_id, document, file)
    chunks = pipeline.build_chunks(document["name"], document["mime"], file, document["chunking"], description)
    vectors = embed_or_postpone([pipeline.embedding_text(document["name"], chunk) for chunk in chunks])
    with connect() as conn:
        repo.replace_chunks(conn, document_id, chunks, vectors)
    return len(chunks)


def run(worker: str):
    print(f"[{worker}] esperando trabajos", flush=True)
    while True:
        with connect() as conn:
            job = repo.claim_job(conn, worker)
        if not job:
            idle()
            continue
        print(f"[{worker}] tomé job {job['id']} (documento {job['document_id']})", flush=True)
        try:
            total = process(job["document_id"])
            with connect() as conn:
                repo.finish_job(conn, job["id"], "done")
            print(f"[{worker}] job {job['id']} listo: {total} chunks", flush=True)
        except Exception as error:
            with connect() as conn:
                repo.finish_job(conn, job["id"], "failed", str(error))
            print(f"[{worker}] job {job['id']} falló: {error}", flush=True)


if __name__ == "__main__":
    run(sys.argv[1] if len(sys.argv) > 1 else "worker-1")
