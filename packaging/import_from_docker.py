import argparse
import json
import sys
from pathlib import Path

import psycopg
from minio import Minio
from psycopg import sql

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from src.desktop import create_schema
from src.platform.postgres import EmbeddedPostgres

TABLES = ("documents", "chunks", "jobs", "events", "agenda_items")
BUCKET = "documents"


def read_arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Copia la biblioteca de Rumia en Docker a la app de escritorio y a una carpeta. No modifica la de Docker.")
    parser.add_argument("--data-dir", type=Path, required=True)
    parser.add_argument("--vault", type=Path, required=True, help="carpeta nueva o vacía donde quedan los archivos")
    parser.add_argument("--from-database", default="postgresql://rag:rag@localhost:5433/rag")
    parser.add_argument("--from-storage", default="localhost:9000")
    return parser.parse_args()


def columns_of(conn, table: str) -> list[str]:
    rows = conn.execute("SELECT column_name FROM information_schema.columns WHERE table_name = %s ORDER BY ordinal_position", (table,))
    return [name for name, in rows]


def copy_table(source, target, table: str):
    wanted = set(columns_of(target, table))
    columns = sql.SQL(", ").join(sql.Identifier(name) for name in columns_of(source, table) if name in wanted)
    read = sql.SQL("COPY {} ({}) TO STDOUT").format(sql.Identifier(table), columns)
    write = sql.SQL("COPY {} ({}) FROM STDIN").format(sql.Identifier(table), columns)
    with source.cursor().copy(read) as rows, target.cursor().copy(write) as destination:
        for block in rows:
            destination.write(block)
    target.execute(sql.SQL("SELECT setval(pg_get_serial_sequence({}, 'id'), coalesce(max(id), 1)) FROM {}").format(
        sql.Literal(table), sql.Identifier(table)))


def copy_recall(source, target):
    row = source.execute("SELECT value::text FROM settings WHERE key = 'recall'").fetchone()
    if row:
        target.execute("INSERT INTO settings (key, value) VALUES ('recall', %s) ON CONFLICT (key) DO UPDATE SET value = excluded.value", row)


def copy_files(source, target, storage: Minio, folder: Path) -> int:
    folder.mkdir(parents=True, exist_ok=True)
    documents = source.execute("SELECT name, storage_key FROM documents").fetchall()
    for name, key in documents:
        if not (folder / name).resolve().is_relative_to(folder.resolve()):
            sys.exit(f"Ruta inválida: {name}")
        storage.fget_object(BUCKET, key, str(folder / name))
    target.execute("UPDATE documents SET storage_key = name")
    return len(documents)


def ensure_tables(database_url: str):
    import os
    os.environ["DATABASE_URL"] = database_url
    from src.main import ensure_tables as ensure
    from src.platform.db import pool
    ensure()
    pool().close()


def count(conn, table: str) -> int:
    return conn.execute(sql.SQL("SELECT count(*) FROM {}").format(sql.Identifier(table))).fetchone()[0]


def main():
    arguments = read_arguments()
    arguments.data_dir.mkdir(parents=True, exist_ok=True)
    if (arguments.data_dir / "postgres" / "postmaster.pid").exists():
        sys.exit("Cerrá Rumia antes de importar.")
    if arguments.vault.exists() and any(arguments.vault.iterdir()):
        sys.exit("La carpeta de destino tiene archivos. Elegí una vacía.")
    postgres = EmbeddedPostgres(arguments.data_dir)
    try:
        postgres.start()
        create_schema(postgres.url)
        ensure_tables(postgres.url)
        with psycopg.connect(arguments.from_database) as source, psycopg.connect(postgres.url) as target:
            source.read_only = True
            if count(target, "documents"):
                sys.exit("La biblioteca de la app ya tiene notas. No se importó nada.")
            for table in TABLES:
                copy_table(source, target, table)
            copy_recall(source, target)
            files = copy_files(source, target, Minio(arguments.from_storage, "rag", "ragragrag", secure=False, region="us-east-1"), arguments.vault)
            for table in TABLES:
                print(f"{table}: {count(source, table)} en Docker, {count(target, table)} en la app")
            print(f"archivos: {files}")
        (arguments.data_dir / "vault.json").write_text(json.dumps({"path": str(arguments.vault.resolve())}, ensure_ascii=False), encoding="utf-8")
    finally:
        postgres.stop()


if __name__ == "__main__":
    main()
