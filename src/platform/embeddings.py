import httpx

from src.platform.config import EMBED_API_KEY, EMBED_MODEL, EMBED_URL

BATCH_SIZE = 64
NOMIC_DOCUMENT_PREFIX = "search_document: "
NOMIC_QUERY_PREFIX = "search_query: "


def embed(texts: list[str]) -> list[list[float]]:
    response = httpx.post(
        f"{EMBED_URL}/embeddings",
        json={"model": EMBED_MODEL, "input": texts},
        headers={"Authorization": f"Bearer {EMBED_API_KEY}"} if EMBED_API_KEY else {},
        timeout=300,
    )
    response.raise_for_status()
    return [item["embedding"] for item in response.json()["data"]]


def uses_nomic_prefixes() -> bool:
    return "nomic" in EMBED_MODEL.lower()


def embed_documents(texts: list[str]) -> list[list[float]]:
    prefix = NOMIC_DOCUMENT_PREFIX if uses_nomic_prefixes() else ""
    vectors = []
    for start in range(0, len(texts), BATCH_SIZE):
        vectors += embed([prefix + text for text in texts[start:start + BATCH_SIZE]])
    return vectors


def embed_query(text: str) -> list[float]:
    prefix = NOMIC_QUERY_PREFIX if uses_nomic_prefixes() else ""
    return embed([prefix + text])[0]
