from psycopg.types.json import Jsonb

from src.platform.db import to_vector


def claim_job(conn, worker: str) -> dict | None:
    return conn.execute("""
        UPDATE jobs SET status = 'running', worker = %s, updated_at = now()
        WHERE id = (
            SELECT id FROM jobs
            WHERE status = 'pending' OR (status = 'running' AND updated_at < now() - interval '5 minutes')
            ORDER BY id FOR UPDATE SKIP LOCKED LIMIT 1
        )
        RETURNING id, document_id
    """, (worker,)).fetchone()


def get_document(conn, document_id: int) -> dict:
    return conn.execute(
        "SELECT name, mime, storage_key, chunking FROM documents WHERE id = %s", (document_id,)
    ).fetchone()


def replace_chunks(conn, document_id: int, chunks: list[dict], vectors: list[list[float]]):
    conn.execute("DELETE FROM chunks WHERE document_id = %s", (document_id,))
    for position, (chunk, vector) in enumerate(zip(chunks, vectors)):
        conn.execute(
            """INSERT INTO chunks (document_id, position, kind, text, location, embedding)
               VALUES (%s, %s, %s, %s, %s, %s::vector)""",
            (document_id, position, chunk["kind"], chunk["text"], Jsonb(chunk["location"]), to_vector(vector)),
        )


def finish_job(conn, job_id: int, status: str, error: str | None = None):
    conn.execute(
        "UPDATE jobs SET status = %s, error = %s, updated_at = now() WHERE id = %s", (status, error, job_id)
    )
