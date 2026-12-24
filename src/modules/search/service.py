import time

from src.modules.events import service as events
from src.modules.search import repo
from src.modules.settings import service as settings
from src.platform.db import connect
from src.platform.embeddings import embed_query
from src.platform.links import document_links, open_url


def nearest(vector: list[float], limit: int) -> list[dict]:
    with connect() as conn:
        rows = repo.nearest_chunks(conn, vector, limit)
    return [with_links(row) for row in rows]


def recalled(vector: list[float], requested: int | None) -> tuple[list[dict], int]:
    recall = settings.recall()
    limit = recall.limit_for(requested)
    rows = [row for row in nearest(vector, limit) if recall.keep(float(row["distance"]))]
    return rows, limit


def search(query: str, limit: int | None = None) -> list[dict]:
    return recalled(embed_query(query), limit)[0]


def traced_search(source: str, tool: str, query: str, limit: int | None = None) -> list[dict]:
    started = time.perf_counter()
    vector = embed_query(query)
    rows, used = recalled(vector, limit)
    elapsed = round((time.perf_counter() - started) * 1000)
    events.record(source, tool, {"query": query, "limit": used, "requested": limit}, rows, elapsed, query_vector=vector)
    return rows


def with_links(row: dict) -> dict:
    storage_key = row.pop("storage_key")
    return {**row, "open_url": open_url(row["document_id"], row["location"]),
            **document_links(row["document_id"], storage_key)}
