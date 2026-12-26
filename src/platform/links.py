from src.platform import storage
from src.platform.config import API_PUBLIC_URL


def file_url(document_id: int) -> str:
    return f"{API_PUBLIC_URL}/documents/{document_id}/file"


def open_url(document_id: int, location: dict | None) -> str:
    page = (location or {}).get("page")
    return f"{file_url(document_id)}#page={page}" if page else file_url(document_id)


def document_links(document_id: int, storage_key: str) -> dict:
    return {
        "file_url": file_url(document_id),
        "storage_uri": storage.storage_uri(storage_key),
        "storage_url": storage.public_url(storage_key) or file_url(document_id),
    }
