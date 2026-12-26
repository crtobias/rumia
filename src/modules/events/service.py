import time
from functools import wraps

from src.modules.events import repo
from src.modules.map import service as map_service
from src.platform.db import connect

CHUNK_TOOLS = {"search_chunks", "search"}
MAX_RECORDED_CHARS = 200


def ensure_table():
    with connect() as conn:
        repo.ensure_table(conn)


def present(event: dict) -> dict:
    vector = event.pop("query_vector", None)
    return {**event, "query_xyz": map_service.project_query(vector) if vector else None}


def latest(limit: int = 50) -> list[dict]:
    with connect() as conn:
        return [present(event) for event in repo.latest_events(conn, limit)]


def after(after_id: int, limit: int = 100) -> list[dict]:
    with connect() as conn:
        return [present(event) for event in repo.events_after(conn, after_id, limit)]


def summarize(tool: str, result) -> tuple[str, list[int], list[float]]:
    if isinstance(result, list) and tool in CHUNK_TOOLS:
        ids = [row["id"] for row in result if "id" in row]
        scores = [float(row["distance"]) for row in result if "distance" in row]
        return f"{len(ids)} chunks", ids, scores
    if isinstance(result, dict) and result.get("chunk_ids"):
        return result.get("name", ""), result["chunk_ids"], []
    if isinstance(result, list):
        return f"{len(result)} resultados", [], []
    if isinstance(result, dict) and "error" in result:
        return result["error"], [], []
    if isinstance(result, dict) and "path" in result:
        return result["path"], [], []
    return "ok", [], []


def shortened(value):
    return value[:MAX_RECORDED_CHARS] + "…" if isinstance(value, str) and len(value) > MAX_RECORDED_CHARS else value


def record(source: str, tool: str, args: dict, result, duration_ms: int, query_vector: list[float] | None = None):
    summary, chunk_ids, scores = summarize(tool, result)
    printable = {name: shortened(value) for name, value in args.items() if name != "content_base64"}
    with connect() as conn:
        repo.insert_event(conn, {"source": source, "tool": tool, "args": printable, "summary": summary,
                                 "chunk_ids": chunk_ids, "scores": scores, "duration_ms": duration_ms,
                                 "query_vector": query_vector})


def tracked(source: str):
    def decorate(action):
        @wraps(action)
        def run(**kwargs):
            started = time.perf_counter()
            result = action(**kwargs)
            record(source, action.__name__, kwargs, result, round((time.perf_counter() - started) * 1000))
            return result
        return run
    return decorate
