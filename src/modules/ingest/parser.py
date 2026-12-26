import io
from pathlib import Path

from pypdf import PdfReader

IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".gif"}
MARKDOWN_EXTENSIONS = {".md", ".markdown"}
BINARY_EXTENSIONS = set(
    ".zip .gz .tar .7z .rar .dmg .exe .msi .bin .so .dylib .dll .mp4 .mov .mkv .webm .avi .mp3 .wav .ogg .m4a .flac "
    ".ttf .otf .woff .woff2 .docx .xlsx .pptx .odt .glb .fbx .blend .psd .sqlite .db .pyc .class .jar .pack .icns .ico".split()
)
SAMPLE_BYTES = 8192
MAX_TEXT_CHARS = 400_000


def file_kind(name: str, mime: str = "") -> str:
    extension = Path(name).suffix.lower()
    if extension == ".pdf" or mime == "application/pdf":
        return "pdf"
    if extension in IMAGE_EXTENSIONS or mime.startswith("image/"):
        return "image"
    if extension in BINARY_EXTENSIONS or mime.startswith(("video/", "audio/", "font/")):
        return "other"
    if extension in MARKDOWN_EXTENSIONS:
        return "markdown"
    return "text"


def is_binary(file: bytes) -> bool:
    return b"\0" in file[:SAMPLE_BYTES]


def to_sections(name: str, file: bytes, mime: str = "") -> list[dict]:
    if file_kind(name, mime) == "pdf":
        pages = PdfReader(io.BytesIO(file)).pages
        return [{"text": page.extract_text() or "", "page": number} for number, page in enumerate(pages, start=1)]
    if is_binary(file):
        return []
    return [{"text": file.decode("utf-8", errors="ignore")[:MAX_TEXT_CHARS], "page": None}]
