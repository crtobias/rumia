from src.platform.db import to_vector

MIN_EF_SEARCH = 40


def nearest_chunks(conn, vector: list[float], limit: int) -> list[dict]:
    conn.execute(f"SET LOCAL hnsw.ef_search = {max(MIN_EF_SEARCH, limit * 2)}")
    return conn.execute("""
        SELECT c.id, c.document_id, d.name AS document, d.mime, d.storage_key, c.kind, c.position, c.text,
               c.location, round((c.embedding <=> %s::vector)::numeric, 3) AS distance
        FROM chunks c JOIN documents d ON d.id = c.document_id
        ORDER BY c.embedding <=> %s::vector
        LIMIT %s
    """, (to_vector(vector), to_vector(vector), limit)).fetchall()
