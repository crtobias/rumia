import importlib.util
import os
import secrets
import socket
import subprocess
import sys
from pathlib import Path

USER = "rumia"
WINDOWS = sys.platform == "win32"
SUFFIX = ".exe" if WINDOWS else ""
HIDDEN_WINDOW = {"creationflags": 0x08000000 | 0x00000200} if WINDOWS else {}
LOCALES = {"darwin": "en_US.UTF-8", "linux": "C.UTF-8"}


def bundled_folder() -> Path:
    if getattr(sys, "frozen", False):
        return Path(sys.executable).parent / "postgres" / "pixeltable_pgserver" / "pginstall"
    package = importlib.util.find_spec("pixeltable_pgserver")
    return Path(package.submodule_search_locations[0]) / "pginstall"


def free_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]


class EmbeddedPostgres:
    def __init__(self, data_dir: Path):
        self.folder = data_dir / "postgres"
        self.password_file = data_dir / "postgres-password"
        self.log = data_dir / "logs" / "postgres.log"
        self.port = 0

    def run(self, program: str, *args: str, output=subprocess.PIPE) -> subprocess.CompletedProcess:
        return subprocess.run(
            [str(bundled_folder() / "bin" / f"{program}{SUFFIX}"), *args],
            stdin=subprocess.DEVNULL, stdout=output, stderr=subprocess.STDOUT,
            env={**os.environ, "LC_ALL": LOCALES.get(sys.platform, "")}, **HIDDEN_WINDOW,
        )

    def initialize(self):
        if (self.folder / "PG_VERSION").exists():
            return
        self.password_file.write_text(secrets.token_urlsafe(24))
        self.password_file.chmod(0o600)
        locale = LOCALES.get(sys.platform)
        attempts = ([f"--locale={locale}"] if locale else []), ["--locale=C"]
        for locale_args in attempts:
            created = self.run("initdb", "-D", str(self.folder), "-U", USER, "--encoding=UTF8",
                               "--auth=scram-sha-256", f"--pwfile={self.password_file}", *locale_args)
            if created.returncode == 0:
                return
        raise RuntimeError(f"No se pudo crear la base de datos: {created.stdout.decode(errors='replace')[-800:]}")

    def start(self):
        self.log.parent.mkdir(parents=True, exist_ok=True)
        self.initialize()
        self.stop()
        self.port = free_port()
        options = f"-p {self.port} -c listen_addresses=127.0.0.1 -c unix_socket_directories="
        with self.log.open("ab") as log:
            started = self.run("pg_ctl", "-s", "-w", "-t", "120", "-D", str(self.folder), "-o", options, "start", output=log)
        if started.returncode:
            raise RuntimeError(f"No arrancó la base de datos. Detalle en {self.log}")

    def stop(self):
        self.run("pg_ctl", "-s", "-w", "-m", "fast", "-D", str(self.folder), "stop", output=subprocess.DEVNULL)

    @property
    def url(self) -> str:
        return f"postgresql://{USER}:{self.password_file.read_text()}@127.0.0.1:{self.port}/postgres"
