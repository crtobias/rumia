import time
from itertools import chain, zip_longest

import httpx

from src.modules.events import service as events
from src.modules.search import repo
from src.modules.settings import service as settings
from src.modules.setup.service import wants_vectors
from src.platform.db import connect
from src.platform.embeddings import embed_query
from src.platform.links import document_links, open_url


MAX_WORD_DISTANCE = 0.5


def nearest(vector: list[float], limit: int) -> list[dict]:
    with connect() as conn:
        rows = repo.nearest_chunks(conn, vector, limit)
    return [with_links(row) for row in rows]


def recalled(vector: list[float], requested: int | None) -> tuple[list[dict], int]:
    recall = settings.recall()
    limit = recall.limit_for(requested)
    rows = [row for row in nearest(vector, limit) if recall.keep(float(row["distance"]))]
    return rows, limit


def containing_words(query: str, requested: int | None) -> tuple[list[dict], int]:
    limit = settings.recall().limit_for(requested)
    with connect() as conn:
        rows = repo.chunks_with_words(conn, query, limit)
    return [with_links(row) for row in rows], limit


def query_vector(query: str) -> list[float] | None:
    if not wants_vectors():
        return None
    try:
        return embed_query(query)
    except httpx.HTTPError:
        return None


def by_meaning_or_words(vector: list[float] | None, query: str, limit: int | None) -> tuple[list[dict], int, str]:
    if vector:
        rows, used = recalled(vector, limit)
        waiting = not_embedded_yet(query, used)
        if waiting:
            return alternate(waiting, rows)[:used], used, "significado y palabras"
        if rows or has_vectors():
            return rows, used, "significado"
    return *containing_words(query, limit), "palabras"


def not_embedded_yet(query: str, limit: int) -> list[dict]:
    with connect() as conn:
        if not repo.any_without_vector(conn):
            return []
        rows = repo.chunks_with_words(conn, query, limit, only_without_vector=True)
    return [with_links(row) for row in rows if row["distance"] <= MAX_WORD_DISTANCE]


def alternate(first: list[dict], second: list[dict]) -> list[dict]:
    return [row for row in chain.from_iterable(zip_longest(first, second)) if row]


def has_vectors() -> bool:
    with connect() as conn:
        return repo.any_vector(conn)


def search(query: str, limit: int | None = None) -> list[dict]:
    return by_meaning_or_words(query_vector(query), query, limit)[0]


def traced_search(source: str, tool: str, query: str, limit: int | None = None) -> list[dict]:
    started = time.perf_counter()
    vector = query_vector(query)
    rows, used, mode = by_meaning_or_words(vector, query, limit)
    elapsed = round((time.perf_counter() - started) * 1000)
    events.record(source, tool, {"query": query, "limit": used, "requested": limit, "mode": mode}, rows, elapsed, query_vector=vector)
    return rows


def with_links(row: dict) -> dict:
    storage_key = row.pop("storage_key")
    return {**row, "open_url": open_url(row["document_id"], row["location"]),
            **document_links(row["document_id"], storage_key)}
