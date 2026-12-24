import sys
import time

from src.modules.ingest import pipeline, repo
from src.platform import storage
from src.platform.db import connect
from src.platform.embeddings import embed_documents


def process(document_id: int) -> int:
    with connect() as conn:
        document = repo.get_document(conn, document_id)
    file = storage.get(document["storage_key"])
    chunks = pipeline.build_chunks(document["name"], document["mime"], file, document["chunking"])
    vectors = embed_documents([pipeline.embedding_text(document["name"], chunk) for chunk in chunks]) if chunks else []
    with connect() as conn:
        repo.replace_chunks(conn, document_id, chunks, vectors)
    return len(chunks)


def run(worker: str):
    print(f"[{worker}] esperando trabajos", flush=True)
    while True:
        with connect() as conn:
            job = repo.claim_job(conn, worker)
        if not job:
            time.sleep(1)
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
