from src.platform.db import to_vector

MIN_EF_SEARCH = 40


def nearest_chunks(conn, vector: list[float], limit: int) -> list[dict]:
    conn.execute(f"SET LOCAL hnsw.ef_search = {max(MIN_EF_SEARCH, limit * 2)}")
    return conn.execute("""
        SELECT c.id, c.document_id, d.name AS document, d.mime, d.storage_key, c.kind, c.position, c.text,
               c.location, round((c.embedding <=> %s::vector)::numeric, 3) AS distance
        FROM chunks c JOIN documents d ON d.id = c.document_id
        WHERE c.embedding IS NOT NULL
        ORDER BY c.embedding <=> %s::vector
        LIMIT %s
    """, (to_vector(vector), to_vector(vector), limit)).fetchall()


def chunks_with_words(conn, query: str, limit: int, only_without_vector: bool = False) -> list[dict]:
    return conn.execute("""
        WITH words AS (
            SELECT DISTINCT plainto_tsquery('spanish', word) AS word
            FROM regexp_split_to_table(%s, '[^[:alnum:]]+') AS word
        ), wanted AS (
            SELECT array_agg(word) AS words, string_agg(word::text, ' | ')::tsquery AS any_word
            FROM words WHERE numnode(word) > 0
        )
        SELECT c.id, c.document_id, d.name AS document, d.mime, d.storage_key, c.kind, c.position, c.text, c.location,
               round(1 - (SELECT count(*) FROM unnest(wanted.words) AS word
                          WHERE to_tsvector('spanish', c.text) @@ word)::numeric / cardinality(wanted.words), 3) AS distance
        FROM wanted, chunks c JOIN documents d ON d.id = c.document_id
        WHERE to_tsvector('spanish', c.text) @@ wanted.any_word AND (NOT %s OR c.embedding IS NULL)
        ORDER BY distance, ts_rank(to_tsvector('spanish', c.text), wanted.any_word, 1) DESC, c.id
        LIMIT %s
    """, (query, only_without_vector, limit)).fetchall()


def any_without_vector(conn) -> bool:
    return conn.execute("SELECT EXISTS (SELECT 1 FROM chunks WHERE embedding IS NULL) AS found").fetchone()["found"]


def any_vector(conn) -> bool:
    return conn.execute("SELECT EXISTS (SELECT 1 FROM chunks WHERE embedding IS NOT NULL) AS found").fetchone()["found"]
