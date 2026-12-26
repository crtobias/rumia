import threading
from dataclasses import asdict, dataclass
from pathlib import Path

import httpx

from src.modules.documents import service as documents
from src.modules.setup import repo
from src.platform import hardware
from src.platform.config import DATA_DIR, EMBED_MODEL, MCP_PUBLIC_URL, OLLAMA_URL, VISION_MODEL
from src.platform.db import connect
from src.platform.ollama import Cancelled, Ollama

MODEL_DOWNLOAD_MB = {"bge-m3": 1200, "qwen2.5vl:3b": 3200, "qwen2.5vl:7b": 6000}
MIN_FREE_DISK_GB = 2


@dataclass
class Choice:
    completed: bool = False
    semantic: bool = True
    vision: bool = False


@dataclass
class Step:
    id: str
    label: str
    state: str = "waiting"
    done: int = 0
    total: int = 0

    def report(self, done: int, total: int):
        self.done, self.total = done, total


class Installation:
    def __init__(self):
        self.lock = threading.Lock()
        self.steps: list[Step] = []
        self.error: str | None = None
        self.thread: threading.Thread | None = None

    @property
    def running(self) -> bool:
        return self.thread is not None and self.thread.is_alive()


installation = Installation()
ollama = Ollama(OLLAMA_URL, Path(DATA_DIR) / "ollama") if DATA_DIR else None


def choice() -> Choice:
    if ollama is None:
        return Choice(completed=True, vision=True)
    with connect() as conn:
        stored = repo.read(conn)
    return Choice(**stored) if stored else Choice()


def save(value: Choice):
    with connect() as conn:
        repo.write(conn, asdict(value))


def wants_vectors() -> bool:
    current = choice()
    return current.completed and current.semantic


def wants_vision() -> bool:
    current = choice()
    return current.completed and current.vision


def status() -> dict:
    if ollama is None:
        return {"managed": False}
    installed = ollama.installed_models()
    return {
        "managed": True,
        **asdict(choice()),
        "hardware": hardware.describe(Path(DATA_DIR)),
        "ollama": ollama.describe(),
        "models": {
            "embeddings": describe_model(EMBED_MODEL, installed),
            "vision": describe_model(VISION_MODEL, installed),
        },
        "mcp_url": MCP_PUBLIC_URL,
        "installing": installation.running,
        "steps": [asdict(step) for step in installation.steps],
        "error": installation.error,
    }


def describe_model(model: str, installed: set[str]) -> dict:
    return {"model": model, "installed": model in installed, "download_mb": MODEL_DOWNLOAD_MB.get(model)}


def choose(semantic: bool, vision: bool) -> dict:
    stop_installation()
    save(Choice(completed=True, semantic=semantic, vision=semantic and vision and hardware.enough_for_vision()))
    if semantic:
        start_installation()
    if wants_vision():
        documents.queue_undescribed_images()
    return status()


def resume():
    if ollama is not None and wants_vectors():
        start_installation()


def stop_installation():
    ollama.cancelled.set()
    if installation.thread:
        installation.thread.join(15)


def start_installation():
    with installation.lock:
        if installation.running:
            return
        ollama.cancelled.clear()
        installation.error = None
        installation.steps = planned_steps()
        installation.thread = threading.Thread(target=install, daemon=True, name="instalacion")
        installation.thread.start()


def planned_steps() -> list[Step]:
    steps = [Step("ollama", "Motor de modelos (Ollama)"), Step("embeddings", "Modelo de búsqueda por significado")]
    return steps + ([Step("vision", "Modelo que lee imágenes")] if choice().vision else [])


def install():
    actions = {
        "ollama": prepare_ollama,
        "embeddings": lambda step: prepare_model(EMBED_MODEL, step),
        "vision": lambda step: prepare_model(VISION_MODEL, step),
    }
    for step in installation.steps:
        step.state = "working"
        try:
            actions[step.id](step)
        except Cancelled:
            step.state = "cancelled"
            return
        except httpx.TransportError:
            return fail(step, "Se cortó la conexión a internet. Lo que ya bajó queda guardado: tocá Reintentar.")
        except Exception as error:
            return fail(step, str(error))
        step.state = "done"


def fail(step: Step, message: str):
    step.state = "failed"
    installation.error = message


def prepare_ollama(step: Step):
    if ollama.describe()["state"] == "missing":
        require_disk((ollama.package() or ("", 0, ""))[1])
        ollama.install(step.report)
    ollama.start()


def prepare_model(model: str, step: Step):
    if model in ollama.installed_models():
        return
    require_disk(MODEL_DOWNLOAD_MB.get(model, 0))
    ollama.pull(model, step.report)


def require_disk(download_mb: int):
    needed = MIN_FREE_DISK_GB + round(download_mb * 2 / 1024)
    free = hardware.free_disk_gb(Path(DATA_DIR))
    if free < needed:
        raise RuntimeError(f"Falta espacio en el disco: hay {free} GB libres y hacen falta {needed} GB.")


def shutdown():
    if ollama is not None:
        ollama.cancelled.set()
        ollama.stop()
