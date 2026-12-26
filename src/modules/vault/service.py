import os
import subprocess
import sys
import threading
import time
from pathlib import Path

from watchfiles import watch

from src.modules.guide import service as guide
from src.modules.vault.sync import synchronize
from src.platform import vault

RETRY_SECONDS = 5
DEBOUNCE_MS = 400
RESCAN_SECONDS = 300

moved = threading.Event()


def start():
    if not vault.is_active():
        return
    prepare(vault.root(), created_by_rumia=not vault.root().exists())
    threading.Thread(target=follow, daemon=True, name="carpeta").start()


def prepare(path: Path, created_by_rumia: bool):
    try:
        path.mkdir(parents=True, exist_ok=True)
        guide.place(path, for_every_agent=created_by_rumia or not any(path.iterdir()))
    except OSError as error:
        print(f"[carpeta] no se pudo preparar {path}: {error}", flush=True)


def follow():
    while True:
        moved.clear()
        try:
            report(synchronize())
            wait_for_changes()
        except Exception as error:
            print(f"[carpeta] {error}", flush=True)
            time.sleep(RETRY_SECONDS)


def report(result: dict):
    if any(result.values()):
        print(f"[carpeta] {result}", flush=True)


def is_relevant(_, path: str) -> bool:
    try:
        return vault.is_visible(Path(path).relative_to(vault.root().resolve()).as_posix())
    except ValueError:
        return True


def wait_for_changes():
    base = vault.root()
    if not base.is_dir():
        time.sleep(RETRY_SECONDS)
        return
    last_scan = time.monotonic()
    for changes in watch(base, watch_filter=is_relevant, debounce=DEBOUNCE_MS, stop_event=moved, yield_on_timeout=True, raise_interrupt=False):
        if changes or time.monotonic() - last_scan > RESCAN_SECONDS:
            report(synchronize())
            last_scan = time.monotonic()


def describe() -> dict:
    if not vault.is_active():
        return {"managed": False}
    path = vault.root()
    return {"managed": True, "path": str(path), "available": path.is_dir(), "guide": guide.NAME}


def change(raw_path: str) -> dict:
    path = Path(raw_path.strip().strip('"')).expanduser()
    if not path.is_absolute():
        raise ValueError("Poné la ruta completa de la carpeta")
    if path.exists() and not path.is_dir():
        raise ValueError("Eso es un archivo, no una carpeta")
    if path.resolve() in (Path.home().resolve(), Path(path.anchor)):
        raise ValueError("Elegí una carpeta de notas, no todo el disco ni toda tu carpeta personal")
    if not path.exists() and not path.parent.is_dir():
        raise ValueError("Esa carpeta no existe")
    with vault.lock:
        prepare(path, created_by_rumia=not path.exists())
        if not path.is_dir() or not os.access(path, os.R_OK | os.W_OK):
            raise ValueError("Rumia no tiene permiso para usar esa carpeta")
        vault.remember(path)
    moved.set()
    return describe()


def open_in_system():
    path = str(vault.root())
    if sys.platform == "win32":
        return os.startfile(path)
    subprocess.Popen(["open" if sys.platform == "darwin" else "xdg-open", path])
