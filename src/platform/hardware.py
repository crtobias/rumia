import platform
import shutil
import subprocess
from functools import cache
from pathlib import Path

import psutil

GIGABYTE = 1024 ** 3
SMALL_VISION_MODEL = "qwen2.5vl:3b"
LARGE_VISION_MODEL = "qwen2.5vl:7b"
MIN_RAM_FOR_EMBEDDINGS_GB = 4
MIN_RAM_FOR_VISION_GB = 8
MIN_RAM_FOR_VISION_WITHOUT_GRAPHICS_GB = 16
MIN_VIDEO_MEMORY_FOR_VISION_GB = 6
MIN_RAM_FOR_LARGE_VISION_GB = 24
MAX_GENTLE_THREADS = 4
SYSTEM_NAMES = {"Darwin": "macOS", "Windows": "Windows", "Linux": "Linux"}


def ram_gb() -> int:
    return round(psutil.virtual_memory().total / GIGABYTE)


def free_disk_gb(folder: Path) -> int:
    return shutil.disk_usage(folder).free // GIGABYTE


def gentle_threads() -> int:
    cores = psutil.cpu_count(logical=False) or psutil.cpu_count() or 2
    return max(1, min(MAX_GENTLE_THREADS, cores // 2))


def is_apple_silicon() -> bool:
    return platform.system() == "Darwin" and platform.machine() == "arm64"


def has_nvidia() -> bool:
    return shutil.which("nvidia-smi") is not None


@cache
def nvidia_memory_gb() -> int:
    program = shutil.which("nvidia-smi")
    if program is None:
        return 0
    query = [program, "--query-gpu=memory.total", "--format=csv,noheader,nounits"]
    hidden_window = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    try:
        output = subprocess.run(query, capture_output=True, text=True, timeout=10, creationflags=hidden_window).stdout
        return max((round(int(line) / 1024) for line in output.split()), default=0)
    except (OSError, ValueError, subprocess.TimeoutExpired):
        return 0


def accelerator() -> str:
    if is_apple_silicon():
        return "Apple Silicon"
    memory = nvidia_memory_gb()
    return f"NVIDIA de {memory} GB" if memory else "sin placa de video"


def has_graphics_for_vision() -> bool:
    return is_apple_silicon() or nvidia_memory_gb() >= MIN_VIDEO_MEMORY_FOR_VISION_GB


def enough_for_embeddings() -> bool:
    return ram_gb() >= MIN_RAM_FOR_EMBEDDINGS_GB


def enough_for_vision() -> bool:
    minimum = MIN_RAM_FOR_VISION_GB if has_graphics_for_vision() else MIN_RAM_FOR_VISION_WITHOUT_GRAPHICS_GB
    return ram_gb() >= minimum


def recommended_vision_model() -> str:
    roomy = has_graphics_for_vision() and ram_gb() >= MIN_RAM_FOR_LARGE_VISION_GB
    return LARGE_VISION_MODEL if roomy else SMALL_VISION_MODEL


def describe(folder: Path) -> dict:
    return {
        "system": SYSTEM_NAMES.get(platform.system(), platform.system()),
        "ram_gb": ram_gb(),
        "free_disk_gb": free_disk_gb(folder),
        "accelerator": accelerator(),
        "enough_for_embeddings": enough_for_embeddings(),
        "enough_for_vision": enough_for_vision(),
        "minimums": {
            "embeddings_ram_gb": MIN_RAM_FOR_EMBEDDINGS_GB,
            "vision_ram_gb": MIN_RAM_FOR_VISION_GB,
            "vision_ram_without_graphics_gb": MIN_RAM_FOR_VISION_WITHOUT_GRAPHICS_GB,
            "vision_video_memory_gb": MIN_VIDEO_MEMORY_FOR_VISION_GB,
        },
    }
