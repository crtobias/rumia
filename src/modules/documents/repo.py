from psycopg.types.json import Jsonb

ENSURE_COLUMNS = """
SELECT pg_advisory_xact_lock(4243);
ALTER TABLE documents ADD COLUMN IF NOT EXISTS content_hash text;
ALTER TABLE documents ADD COLUMN IF NOT EXISTS modified bigint;
ALTER TABLE documents ADD COLUMN IF NOT EXISTS description text;
CREATE INDEX IF NOT EXISTS documents_name ON documents (name);
ALTER TABLE chunks ALTER COLUMN embedding DROP NOT NULL;
CREATE INDEX IF NOT EXISTS chunks_words ON chunks USING gin (to_tsvector('spanish', text));
CREATE INDEX IF NOT EXISTS chunks_without_vector ON chunks (id) WHERE embedding IS NULL
"""


def ensure_columns(conn):
    conn.execute(ENSURE_COLUMNS)


def insert_document(conn, name: str, mime: str, size: int, chunking: dict, content_hash: str) -> int:
    row = conn.execute(
        """INSERT INTO documents (name, mime, size, storage_key, chunking, content_hash)
           VALUES (%s, %s, %s, '', %s, %s) RETURNING id""",
        (name, mime, size, Jsonb(chunking), content_hash),
    ).fetchone()
    return row["id"]


def find_by_name(conn, name: str) -> dict | None:
    return conn.execute(
        "SELECT id, storage_key, content_hash, chunking FROM documents WHERE name = %s ORDER BY id LIMIT 1", (name,)
    ).fetchone()


def replace_content(conn, document_id: int, mime: str, size: int, content_hash: str):
    conn.execute("UPDATE documents SET mime = %s, size = %s, content_hash = %s, description = NULL WHERE id = %s",
                 (mime, size, content_hash, document_id))


def set_modified(conn, document_id: int, modified: int | None):
    conn.execute("UPDATE documents SET modified = %s WHERE id = %s", (modified, document_id))


def set_description(conn, document_id: int, description: str):
    conn.execute("UPDATE documents SET description = %s WHERE id = %s", (description, document_id))


def undescribed_images(conn) -> list[dict]:
    return conn.execute("""SELECT id, name, size FROM documents
                           WHERE mime LIKE 'image/%%' AND description IS NULL ORDER BY name""").fetchall()


def tracked_files(conn) -> list[dict]:
    return conn.execute("SELECT id, name, size, modified, content_hash FROM documents").fetchall()


def set_storage_key(conn, document_id: int, storage_key: str):
    conn.execute("UPDATE documents SET storage_key = %s WHERE id = %s", (storage_key, document_id))


def set_chunking(conn, document_id: int, chunking: dict):
    conn.execute("UPDATE documents SET chunking = %s WHERE id = %s", (Jsonb(chunking), document_id))


def insert_job(conn, document_id: int) -> int:
    row = conn.execute("INSERT INTO jobs (document_id) VALUES (%s) RETURNING id", (document_id,)).fetchone()
    return row["id"]


def get_document(conn, document_id: int) -> dict | None:
    return conn.execute("""
        SELECT d.id, d.name, d.mime, d.size, d.storage_key, d.chunking, d.description, d.created_at,
               (SELECT status FROM jobs WHERE document_id = d.id ORDER BY id DESC LIMIT 1) AS status,
               (SELECT error FROM jobs WHERE document_id = d.id ORDER BY id DESC LIMIT 1) AS error,
               (SELECT count(*) FROM chunks WHERE document_id = d.id) AS chunks
        FROM documents d WHERE d.id = %s
    """, (document_id,)).fetchone()


def delete_document(conn, document_id: int) -> dict | None:
    return conn.execute("DELETE FROM documents WHERE id = %s RETURNING storage_key", (document_id,)).fetchone()


def list_documents(conn) -> list[dict]:
    return conn.execute("""
        SELECT d.id, d.name, d.mime, d.size, d.storage_key, d.chunking, d.created_at,
               (SELECT status FROM jobs WHERE document_id = d.id ORDER BY id DESC LIMIT 1) AS status,
               (SELECT count(*) FROM chunks WHERE document_id = d.id) AS chunks
        FROM documents d ORDER BY d.id DESC
    """).fetchall()


def list_chunks(conn, document_id: int) -> list[dict]:
    return conn.execute(
        "SELECT id, position, kind, text, location FROM chunks WHERE document_id = %s ORDER BY position",
        (document_id,),
    ).fetchall()


def list_jobs(conn) -> list[dict]:
    return conn.execute(
        "SELECT id, document_id, status, worker, error, created_at, updated_at FROM jobs ORDER BY id DESC LIMIT 50"
    ).fetchall()


def set_name(conn, document_id: int, name: str, storage_key: str):
    conn.execute("UPDATE documents SET name = %s, storage_key = %s WHERE id = %s", (name, storage_key, document_id))


def names_under(conn, folder: str) -> list[dict]:
    return conn.execute(
        "SELECT id, name, storage_key FROM documents WHERE starts_with(name, %s) ORDER BY id", (folder + "/",)
    ).fetchall()
