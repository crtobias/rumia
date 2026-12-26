import argparse
import os
import signal
import sys
import threading
from pathlib import Path

import psycopg

APP_ORIGINS = ("tauri://localhost", "http://tauri.localhost", "https://tauri.localhost", "http://localhost:1420")
WORKERS = 2
ROOT = Path(getattr(sys, "_MEIPASS", Path(__file__).parent.parent))


def read_arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog="rumia-server")
    parser.add_argument("--data-dir", type=Path, required=True)
    parser.add_argument("--vault", type=Path)
    parser.add_argument("--api-port", type=int, default=8000)
    parser.add_argument("--mcp-port", type=int, default=8001)
    parser.add_argument("--follow-parent", action="store_true")
    return parser.parse_args()


def configure(arguments: argparse.Namespace, database_url: str):
    from src.platform.hardware import recommended_vision_model
    from src.platform.ollama import pick_url
    api_url = f"http://localhost:{arguments.api_port}"
    os.environ.update({
        "RUMIA_DATA_DIR": str(arguments.data_dir),
        "DATABASE_URL": database_url,
        "OLLAMA_URL": pick_url(),
        "VISION_MODEL": recommended_vision_model(),
        "API_PUBLIC_URL": api_url,
        "MCP_HOST": "127.0.0.1",
        "MCP_PORT": str(arguments.mcp_port),
        "ALLOWED_ORIGINS": ",".join(APP_ORIGINS),
    })
    if arguments.vault:
        os.environ["RUMIA_VAULT"] = str(arguments.vault)


def create_schema(database_url: str):
    with psycopg.connect(database_url) as conn:
        if conn.execute("SELECT to_regclass('documents')").fetchone()[0] is None:
            conn.execute((ROOT / "db" / "schema.sql").read_text(encoding="utf-8"))


def start_background():
    from src.mcp_server import mcp
    from src.modules.ingest import repo, worker
    from src.modules.setup import service as setup
    from src.modules.vault import service as vault
    from src.platform.config import MCP_HOST, MCP_PORT
    from src.platform.db import connect
    with connect() as conn:
        repo.release_running_jobs(conn)
    vault.start()
    for number in range(1, WORKERS + 1):
        threading.Thread(target=worker.run, args=(f"worker-{number}",), daemon=True).start()
    threading.Thread(target=mcp.run, args=("streamable-http",), kwargs={"host": MCP_HOST, "port": MCP_PORT}, daemon=True).start()
    setup.resume()


def stop_with_parent(server):
    sys.stdin.buffer.read()
    server.should_exit = True


def serve(arguments: argparse.Namespace):
    import uvicorn
    from src.main import app, ensure_tables
    from src.modules.setup import service as setup
    ensure_tables()
    start_background()
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=arguments.api_port, log_level="warning", timeout_graceful_shutdown=2))
    if arguments.follow_parent:
        threading.Thread(target=stop_with_parent, args=(server,), daemon=True).start()
    try:
        server.run()
    finally:
        setup.shutdown()


def forget_frozen_libraries():
    if getattr(sys, "frozen", False):
        os.environ.pop("LD_LIBRARY_PATH", None)


def main():
    from src.platform.postgres import EmbeddedPostgres
    forget_frozen_libraries()
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    arguments = read_arguments()
    arguments.data_dir.mkdir(parents=True, exist_ok=True)
    postgres = EmbeddedPostgres(arguments.data_dir)
    try:
        postgres.start()
        create_schema(postgres.url)
        configure(arguments, postgres.url)
        serve(arguments)
    finally:
        postgres.stop()


if __name__ == "__main__":
    main()
