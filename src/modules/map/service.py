import re
from dataclasses import dataclass
from pathlib import PurePosixPath

import numpy as np

from src.modules.map import repo
from src.modules.setup.service import wants_vectors
from src.platform.db import connect

LINKS_PER_DOCUMENT = 2
BOX = 0.9


@dataclass
class Projection:
    mean: np.ndarray
    axes: np.ndarray
    scale: np.ndarray

    def apply(self, vectors: np.ndarray) -> np.ndarray:
        return np.clip((vectors - self.mean) @ self.axes.T / self.scale * BOX, -1, 1)


@dataclass
class CachedMap:
    signature: str
    payload: dict
    projection: Projection | None


cache: CachedMap | None = None


VECTOR_HEADER_BYTES = 4


def parse_vector(raw: bytes) -> np.ndarray:
    return np.frombuffer(raw, dtype=">f4", offset=VECTOR_HEADER_BYTES).astype(np.float32)


def fit_projection(vectors: np.ndarray) -> Projection | None:
    if len(vectors) == 0:
        return None
    mean = vectors.mean(axis=0)
    centered = vectors - mean
    if len(vectors) < 4:
        axes = np.eye(3, vectors.shape[1], dtype=np.float32)
    else:
        _, eigenvectors = np.linalg.eigh(centered.T @ centered)
        axes = eigenvectors[:, ::-1][:, :3].T.astype(np.float32)
    scale = np.abs(centered @ axes.T).max(axis=0)
    scale[scale == 0] = 1
    return Projection(mean, axes, scale)


def normalized(vectors: np.ndarray) -> np.ndarray:
    norms = np.linalg.norm(vectors, axis=1, keepdims=True)
    norms[norms == 0] = 1
    return vectors / norms


def document_links(document_ids: list[int], centroids: np.ndarray) -> list[dict]:
    if len(document_ids) < 2:
        return []
    unit = normalized(centroids)
    links = {}
    for row, source in enumerate(document_ids):
        similarity = unit @ unit[row]
        similarity[row] = -1
        for column in np.argpartition(similarity, -LINKS_PER_DOCUMENT)[-LINKS_PER_DOCUMENT:]:
            target = document_ids[column]
            key = tuple(sorted((source, target)))
            links[key] = {"source": key[0], "target": key[1], "similarity": round(float(similarity[column]), 3)}
    return list(links.values())


WIKI_LINK = re.compile(r"\[\[([^\]|#]+)[^\]]*\]\]")


NOTE_EXTENSIONS = (".md", ".markdown", ".txt", ".pdf")


def note_key(name: str) -> str:
    base = PurePosixPath(name.strip()).name.lower()
    return next((base.removesuffix(extension) for extension in NOTE_EXTENSIONS if base.endswith(extension)), base)


def wiki_links(documents: list[dict], rows: list[dict]) -> list[dict]:
    by_key = {}
    for document in documents:
        by_key.setdefault(note_key(document["name"]), document["id"])
    pairs = set()
    for row in rows:
        for target_name in WIKI_LINK.findall(row["text"]):
            target = by_key.get(note_key(target_name))
            if target is not None and target != row["document_id"]:
                pairs.add(tuple(sorted((row["document_id"], target))))
    return [{"source": source, "target": target, "similarity": 1.0, "kind": "link"} for source, target in pairs]


def merge_links(similar: list[dict], linked: list[dict]) -> list[dict]:
    merged = {(link["source"], link["target"]): {**link, "kind": "similar"} for link in similar}
    for link in linked:
        previous = merged.get((link["source"], link["target"]))
        merged[(link["source"], link["target"])] = {**link, "similarity": previous["similarity"] if previous else link["similarity"]}
    return list(merged.values())


def build(signature: str) -> CachedMap:
    with connect() as conn:
        documents = repo.documents(conn)
        rows = repo.chunks_with_vectors(conn)
        linking_chunks = repo.chunks_with_wiki_links(conn)
    vectors = np.stack([parse_vector(row["embedding"]) for row in rows]) if rows else np.zeros((0, 1), dtype=np.float32)
    projection = fit_projection(vectors)
    points = projection.apply(vectors) if projection else np.zeros((0, 3))
    chunks = [{"id": row["id"], "document_id": row["document_id"], "position": row["position"],
               "preview": row["preview"], "xyz": [round(float(value), 4) for value in point]}
              for row, point in zip(rows, points)]
    owners = np.array([row["document_id"] for row in rows])
    placed = set(owners.tolist())
    with_chunks = [document["id"] for document in documents if document["id"] in placed]
    centroids = np.stack([vectors[owners == document_id].mean(axis=0) for document_id in with_chunks]) if with_chunks else np.zeros((0, 1))
    payload = {"version": signature, "dims": int(vectors.shape[1]) if rows else 0, "documents": documents, "chunks": chunks, "links": merge_links(document_links(with_chunks, centroids), wiki_links(documents, linking_chunks))}
    return CachedMap(signature, payload, projection)


def current() -> CachedMap:
    global cache
    with connect() as conn:
        signature = repo.signature(conn)
    if cache is None or cache.signature != signature:
        cache = build(signature)
    return cache


def version() -> dict:
    with connect() as conn:
        return {"version": repo.signature(conn), "pending": repo.pending_jobs(conn),
                "without_vector": repo.chunks_without_vector(conn) if wants_vectors() else 0}


def build_map() -> dict:
    return current().payload


def project_query(vector: list[float]) -> list[float] | None:
    projection = current().projection
    if projection is None or len(vector) != projection.mean.shape[0]:
        return None
    return [round(float(value), 4) for value in projection.apply(np.array([vector], dtype=np.float32))[0]]


def linked(document_id: int) -> list[str]:
    with connect() as conn:
        documents, rows = repo.documents(conn), repo.chunks_with_wiki_links(conn)
    names = {document["id"]: document["name"] for document in documents}
    ends = [(link["source"], link["target"]) for link in wiki_links(documents, rows)]
    return sorted(names[target if source == document_id else source] for source, target in ends if document_id in (source, target))


def similar(document_id: int, limit: int = 6) -> list[dict]:
    with connect() as conn:
        return repo.similar_to_document(conn, document_id, limit)
