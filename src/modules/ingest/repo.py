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
        "SELECT name, mime, storage_key, chunking, description FROM documents WHERE id = %s", (document_id,)
    ).fetchone()


def set_description(conn, document_id: int, description: str):
    conn.execute("UPDATE documents SET description = %s WHERE id = %s", (description, document_id))


def replace_chunks(conn, document_id: int, chunks: list[dict], vectors: list[list[float] | None]):
    conn.execute("DELETE FROM chunks WHERE document_id = %s", (document_id,))
    for position, (chunk, vector) in enumerate(zip(chunks, vectors)):
        conn.execute(
            """INSERT INTO chunks (document_id, position, kind, text, location, embedding)
               VALUES (%s, %s, %s, %s, %s, %s::vector)""",
            (document_id, position, chunk["kind"], chunk["text"], Jsonb(chunk["location"]), to_vector(vector) if vector else None),
        )


def chunks_without_vector(conn, limit: int) -> list[dict]:
    return conn.execute("""
        SELECT c.id, c.text, c.location, d.name FROM chunks c JOIN documents d ON d.id = c.document_id
        WHERE c.embedding IS NULL ORDER BY c.id LIMIT %s FOR UPDATE OF c SKIP LOCKED
    """, (limit,)).fetchall()


def set_vector(conn, chunk_id: int, vector: list[float]):
    conn.execute("UPDATE chunks SET embedding = %s::vector WHERE id = %s", (to_vector(vector), chunk_id))


def release_running_jobs(conn):
    conn.execute("UPDATE jobs SET status = 'pending' WHERE status = 'running'")


def finish_job(conn, job_id: int, status: str, error: str | None = None):
    conn.execute(
        "UPDATE jobs SET status = %s, error = %s, updated_at = now() WHERE id = %s", (status, error, job_id)
    )
