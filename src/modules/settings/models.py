import httpx

from src.platform.config import EMBED_URL, EMBED_MODEL, VISION_MODEL, VISION_URL


def installed_models(base_url: str) -> set[str] | None:
    try:
        response = httpx.get(f"{base_url}/models", timeout=3)
        response.raise_for_status()
    except httpx.HTTPError:
        return None
    return {item["id"] for item in response.json().get("data", [])}


def is_installed(model: str, installed: set[str] | None) -> bool | None:
    if installed is None:
        return None
    return any(name == model or name == f"{model}:latest" for name in installed)


def describe(role: str, model: str, base_url: str) -> dict:
    return {"role": role, "model": model, "url": base_url, "installed": is_installed(model, installed_models(base_url))}


def models() -> dict:
    return {"embeddings": describe("embeddings", EMBED_MODEL, EMBED_URL), "vision": describe("vision", VISION_MODEL, VISION_URL)}
