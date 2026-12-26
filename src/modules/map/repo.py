def signature(conn) -> str:
    row = conn.execute("""
        SELECT (SELECT count(*) FROM chunks) AS chunks, (SELECT coalesce(max(id), 0) FROM chunks) AS last_chunk,
               (SELECT count(embedding) FROM chunks) AS vectors,
               (SELECT count(*) FROM documents) AS documents, (SELECT coalesce(max(id), 0) FROM documents) AS last_document,
               (SELECT left(md5(coalesce(string_agg(name, '|' ORDER BY id), '')), 10) FROM documents) AS names
    """).fetchone()
    return f"{row['chunks']}-{row['last_chunk']}-{row['vectors']}-{row['documents']}-{row['last_document']}-{row['names']}"


def pending_jobs(conn) -> int:
    return conn.execute("SELECT count(*) AS total FROM jobs WHERE status IN ('pending', 'running')").fetchone()["total"]


def chunks_without_vector(conn) -> int:
    return conn.execute("SELECT count(*) AS total FROM chunks WHERE embedding IS NULL").fetchone()["total"]


def documents(conn) -> list[dict]:
    return conn.execute("""
        SELECT d.id, d.name, d.mime, (SELECT count(*) FROM chunks WHERE document_id = d.id) AS chunks
        FROM documents d ORDER BY d.name
    """).fetchall()


def chunks_with_vectors(conn) -> list[dict]:
    return conn.execute("""
        SELECT id, document_id, position, left(text, 120) AS preview, vector_send(embedding) AS embedding
        FROM chunks WHERE embedding IS NOT NULL ORDER BY document_id, position
    """).fetchall()


def chunks_with_wiki_links(conn) -> list[dict]:
    return conn.execute("SELECT document_id, text FROM chunks WHERE text LIKE '%%[[%%'").fetchall()


def similar_to_document(conn, document_id: int, limit: int) -> list[dict]:
    return conn.execute("""
        WITH center AS (SELECT avg(embedding) AS v FROM chunks WHERE document_id = %s)
        SELECT c.id, c.document_id, d.name AS document, c.position, left(c.text, 200) AS text,
               round((c.embedding <=> center.v)::numeric, 3) AS distance
        FROM chunks c JOIN documents d ON d.id = c.document_id, center
        WHERE c.document_id <> %s AND c.embedding IS NOT NULL AND center.v IS NOT NULL
        ORDER BY c.embedding <=> center.v
        LIMIT %s
    """, (document_id, document_id, limit)).fetchall()
