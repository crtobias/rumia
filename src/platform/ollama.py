import hashlib
import json
import os
import platform
import re
import shutil
import subprocess
import sys
import tarfile
import threading
import time
import zipfile
from pathlib import Path
from typing import Callable
from urllib.parse import urlparse

import httpx

from src.platform.hardware import has_nvidia

Progress = Callable[[int, int], None]

DEFAULT_PORT = 11434
FALLBACK_PORT = 11534
MIN_VERSION = (0, 7, 0)
RELEASE = "v0.40.26"
RELEASE_URL = f"https://github.com/ollama/ollama/releases/download/{RELEASE}"
PACKAGES = {
    ("Darwin", "arm64"): ("ollama-darwin.tgz", 199, "9398294c675959cbe0e01aa87682dc01efd36a38d307eaa7ce1ba4bae040ab3c"),
    ("Darwin", "x86_64"): ("ollama-darwin.tgz", 199, "9398294c675959cbe0e01aa87682dc01efd36a38d307eaa7ce1ba4bae040ab3c"),
    ("Linux", "x86_64"): ("ollama-linux-amd64.tar.zst", 1757, "af4d3fd9162092b20626fcf1c28903d45fffe4b32a58a10343121467122a802d"),
    ("Linux", "aarch64"): ("ollama-linux-arm64.tar.zst", 1823, "9be76f2e6c315b9d60b4a4bdcf6620e91bb742ab238f0daffb71a4c8e110aaaa"),
    ("Windows", "AMD64"): ("ollama-windows-amd64.zip", 1812, "29af00634c3e9122d0c48bc4973b96b5a1fd62ce359b0a25043c36c522bfc891"),
    ("Windows", "ARM64"): ("ollama-windows-arm64.zip", 468, "fe1fd4d173883f2f4cc2dee2b33df05412afdc7ca4635690a3048aaa67687984"),
}
WINDOWS = sys.platform == "win32"
BINARY_NAME = "ollama.exe" if WINDOWS else "ollama"
HIDDEN_WINDOW = {"creationflags": 0x08000000} if WINDOWS else {}
CHUNK_BYTES = 1024 * 1024
START_TIMEOUT_SECONDS = 60
NVIDIA_FOLDER = "cuda"
KEEP_LOADED = "2m"


class Cancelled(Exception):
    pass


def parse_version(text: str) -> tuple[int, ...] | None:
    found = re.search(r"(\d+)\.(\d+)\.(\d+)", text)
    return tuple(int(part) for part in found.groups()) if found else None


def is_current(version: str | None) -> bool:
    return (parse_version(version or "") or (0,)) >= MIN_VERSION


def running_version(url: str) -> str | None:
    try:
        response = httpx.get(f"{url}/api/version", timeout=2)
        return response.json().get("version") if response.is_success else None
    except (httpx.HTTPError, ValueError):
        return None


def pick_url() -> str:
    default = f"http://127.0.0.1:{DEFAULT_PORT}"
    version = running_version(default)
    return default if version is None or is_current(version) else f"http://127.0.0.1:{FALLBACK_PORT}"


def known_locations() -> list[Path]:
    found = shutil.which("ollama")
    candidates = [Path(found)] if found else []
    if WINDOWS:
        return candidates + [Path(os.getenv("LOCALAPPDATA", "")) / "Programs" / "Ollama" / BINARY_NAME]
    return candidates + [
        Path("/Applications/Ollama.app/Contents/Resources/ollama"),
        Path("/opt/homebrew/bin/ollama"),
        Path("/usr/local/bin/ollama"),
        Path("/usr/bin/ollama"),
    ]


def binary_version(binary: Path) -> str | None:
    try:
        shown = subprocess.run([str(binary), "--version"], capture_output=True, text=True, timeout=15, **HIDDEN_WINDOW)
    except (OSError, subprocess.TimeoutExpired):
        return None
    version = parse_version(shown.stdout + shown.stderr)
    return ".".join(map(str, version)) if version else None


class Ollama:
    def __init__(self, url: str, folder: Path):
        self.url = url
        self.folder = folder
        self.process: subprocess.Popen | None = None
        self.cancelled = threading.Event()

    @property
    def managed_binary(self) -> Path | None:
        return next((path for path in (self.folder / "bin" / BINARY_NAME, self.folder / BINARY_NAME) if path.is_file()), None)

    def usable_binary(self) -> Path | None:
        candidates = [*known_locations(), *([self.managed_binary] if self.managed_binary else [])]
        return next((path for path in candidates if path.is_file() and is_current(binary_version(path))), None)

    def outdated_version(self) -> str | None:
        versions = [binary_version(path) for path in known_locations() if path.is_file()]
        return next((version for version in versions if version and not is_current(version)), None)

    def describe(self) -> dict:
        version = running_version(self.url)
        binary = None if version else self.usable_binary()
        package = self.package()
        return {
            "state": "running" if version else "installed" if binary else "missing",
            "version": version or (binary_version(binary) if binary else None),
            "outdated": self.outdated_version() if not version and not binary else None,
            "download_mb": package[1] if package else None,
        }

    def package(self) -> tuple[str, int, str] | None:
        return PACKAGES.get((platform.system(), platform.machine()))

    def install(self, report: Progress):
        package = self.package()
        if not package:
            raise RuntimeError("No hay Ollama para este sistema. Instalalo desde ollama.com y volvé a abrir Rumia.")
        name, _, expected_hash = package
        self.folder.parent.mkdir(parents=True, exist_ok=True)
        archive = self.folder.parent / name
        self.download(f"{RELEASE_URL}/{name}", archive, report)
        if file_hash(archive) != expected_hash:
            archive.unlink()
            raise RuntimeError("La descarga de Ollama llegó dañada. Probá de nuevo.")
        unpacked = self.folder.with_name("ollama-nuevo")
        shutil.rmtree(unpacked, ignore_errors=True)
        unpack(archive, unpacked)
        shutil.rmtree(self.folder, ignore_errors=True)
        unpacked.rename(self.folder)
        archive.unlink()

    def download(self, url: str, target: Path, report: Progress):
        partial = target.with_name(target.name + ".part")
        already = partial.stat().st_size if partial.exists() else 0
        headers = {"Range": f"bytes={already}-"} if already else {}
        with httpx.stream("GET", url, headers=headers, follow_redirects=True, timeout=60) as response:
            if response.status_code == 416:
                partial.unlink()
                return self.download(url, target, report)
            response.raise_for_status()
            resumed = response.status_code == 206
            done = already if resumed else 0
            total = done + int(response.headers.get("content-length", 0))
            with partial.open("ab" if resumed else "wb") as file:
                for block in response.iter_bytes(CHUNK_BYTES):
                    self.stop_if_cancelled()
                    file.write(block)
                    done += len(block)
                    report(done, total)
        partial.replace(target)

    def start(self):
        if running_version(self.url):
            return
        binary = self.usable_binary()
        if not binary:
            raise RuntimeError("Ollama no está instalado")
        log_file = self.folder.parent / "logs" / "ollama.log"
        log_file.parent.mkdir(parents=True, exist_ok=True)
        with log_file.open("ab") as log:
            self.process = subprocess.Popen(
                [str(binary), "serve"], stdin=subprocess.DEVNULL, stdout=log, stderr=log,
                env={**os.environ, "OLLAMA_HOST": urlparse(self.url).netloc, "OLLAMA_KEEP_ALIVE": KEEP_LOADED, "OLLAMA_NUM_PARALLEL": "1"}, **HIDDEN_WINDOW,
            )
        deadline = time.monotonic() + START_TIMEOUT_SECONDS
        while time.monotonic() < deadline:
            if running_version(self.url):
                return
            if self.process.poll() is not None:
                break
            time.sleep(0.3)
        raise RuntimeError(f"Ollama no arrancó. Detalle en {log_file}")

    def stop(self):
        if self.process and self.process.poll() is None:
            self.process.terminate()
            try:
                self.process.wait(8)
            except subprocess.TimeoutExpired:
                self.process.kill()

    def installed_models(self) -> set[str]:
        try:
            response = httpx.get(f"{self.url}/api/tags", timeout=3)
            response.raise_for_status()
        except httpx.HTTPError:
            return models_on_disk()
        return {item["name"].removesuffix(":latest") for item in response.json().get("models", [])}

    def pull(self, model: str, report: Progress):
        layers: dict[str, tuple[int, int]] = {}
        with httpx.stream("POST", f"{self.url}/api/pull", json={"model": model}, timeout=300) as response:
            response.raise_for_status()
            for line in response.iter_lines():
                self.stop_if_cancelled()
                update = json.loads(line) if line else {}
                if update.get("error"):
                    raise RuntimeError(f"No se pudo bajar {model}: {update['error']}")
                if update.get("digest") and update.get("total"):
                    layers[update["digest"]] = (update.get("completed", 0), update["total"])
                    report(sum(done for done, _ in layers.values()), sum(total for _, total in layers.values()))

    def stop_if_cancelled(self):
        if self.cancelled.is_set():
            raise Cancelled


def models_on_disk() -> set[str]:
    folder = Path(os.getenv("OLLAMA_MODELS") or Path.home() / ".ollama" / "models")
    library = folder / "manifests" / "registry.ollama.ai" / "library"
    return {f"{path.parent.name}:{path.name}".removesuffix(":latest") for path in library.glob("*/*") if path.is_file()}


def file_hash(path: Path) -> str:
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def is_needed(name: str) -> bool:
    return has_nvidia() or not any(NVIDIA_FOLDER in part for part in Path(name).parts[:-1])


def unpack(archive: Path, folder: Path):
    folder.mkdir(parents=True)
    if archive.suffix == ".zip":
        with zipfile.ZipFile(archive) as package:
            package.extractall(folder, [name for name in package.namelist() if is_needed(name)])
    elif archive.suffix == ".zst":
        import zstandard
        with archive.open("rb") as raw, zstandard.ZstdDecompressor().stream_reader(raw) as plain:
            with tarfile.open(fileobj=plain, mode="r|") as package:
                extract_needed(package, folder)
    else:
        with tarfile.open(archive) as package:
            extract_needed(package, folder)


def extract_needed(package: tarfile.TarFile, folder: Path):
    for member in package:
        if is_needed(member.name):
            package.extract(member, folder, filter="data")
