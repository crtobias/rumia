import json
import os
import threading
import unicodedata
from pathlib import Path

from src.platform.config import DATA_DIR, DEFAULT_VAULT

SKIPPED_FOLDERS = {"node_modules", "dist", "build", "target", "__pycache__", "venv"}
TRASH = ".trash"
CHOICE_FILE = "vault.json"

lock = threading.RLock()


def is_active() -> bool:
    return bool(DATA_DIR)


def choice_path() -> Path:
    return Path(DATA_DIR) / CHOICE_FILE


def root() -> Path:
    if choice_path().exists():
        return Path(json.loads(choice_path().read_text(encoding="utf-8"))["path"])
    return Path(DEFAULT_VAULT)


def remember(path: Path):
    choice_path().write_text(json.dumps({"path": str(path)}, ensure_ascii=False), encoding="utf-8")


def is_visible(name: str) -> bool:
    *folders, file = name.split("/")
    return not file.startswith(".") and not any(folder.startswith(".") or folder in SKIPPED_FOLDERS for folder in folders)


def path_of(name: str) -> Path:
    if any(part.startswith(".") for part in name.split("/")):
        raise ValueError("Rumia no toca archivos ni carpetas ocultas (los que empiezan con punto)")
    base = root().resolve()
    path = base / name
    if not path.resolve().is_relative_to(base):
        raise ValueError("La ruta sale de la carpeta de Rumia")
    return path


def name_of(path: Path, base: Path) -> str:
    raw = path.relative_to(base).as_posix()
    composed = unicodedata.normalize("NFC", raw)
    return composed if composed == raw or (base / composed).exists() else raw


def scan() -> dict[str, tuple[int, int]]:
    base = root()
    found = {}
    for folder, folders, files in os.walk(base):
        folders[:] = [name for name in folders if not name.startswith(".") and name not in SKIPPED_FOLDERS]
        for file in files:
            path = Path(folder) / file
            if file.startswith(".") or path.is_symlink():
                continue
            try:
                details = path.stat()
            except OSError:
                continue
            found[name_of(path, base)] = (details.st_size, details.st_mtime_ns)
    return found


def write(name: str, content: bytes):
    path = path_of(name)
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(f".{path.name}.rumia-tmp")
    temporary.write_bytes(content)
    if path.exists():
        temporary.chmod(path.stat().st_mode)
    temporary.replace(path)


def modified_at(name: str) -> int:
    return path_of(name).stat().st_mtime_ns


def move(source: str, target: str):
    origin, destination = path_of(source), path_of(target)
    if destination.exists() and not destination.samefile(origin):
        raise ValueError(f"Ya existe {target}")
    destination.parent.mkdir(parents=True, exist_ok=True)
    origin.rename(destination)


def free_trash_path(name: str) -> Path:
    path = root() / TRASH / name
    attempt = 1
    while path.exists():
        path = (root() / TRASH / name).with_stem(f"{Path(name).stem} {attempt}")
        attempt += 1
    return path


def trash(name: str):
    path = path_of(name)
    if not path.exists():
        return
    destination = free_trash_path(name)
    destination.parent.mkdir(parents=True, exist_ok=True)
    path.rename(destination)
