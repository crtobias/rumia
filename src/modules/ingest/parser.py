import io
from pathlib import Path

from pypdf import PdfReader

IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".gif"}
MARKDOWN_EXTENSIONS = {".md", ".markdown"}


def file_kind(name: str, mime: str = "") -> str:
    extension = Path(name).suffix.lower()
    if extension == ".pdf" or mime == "application/pdf":
        return "pdf"
    if extension in IMAGE_EXTENSIONS or mime.startswith("image/"):
        return "image"
    if extension in MARKDOWN_EXTENSIONS:
        return "markdown"
    return "text"


def to_sections(name: str, file: bytes, mime: str = "") -> list[dict]:
    if file_kind(name, mime) == "pdf":
        pages = PdfReader(io.BytesIO(file)).pages
        return [{"text": page.extract_text() or "", "page": number} for number, page in enumerate(pages, start=1)]
    return [{"text": file.decode("utf-8", errors="ignore"), "page": None}]
