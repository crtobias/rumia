import hashlib
import importlib.util
import shutil
import subprocess
import sys
import tarfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / "build"
SERVER = WORK / "dist" / "rumia-server"
RESOURCES = ROOT / "desktop" / "src-tauri" / "resources"
ARCHIVE = RESOURCES / "rumia-server.tar.gz"
SUFFIX = ".exe" if sys.platform == "win32" else ""
UNUSED_POSTGRES_PROGRAMS = (
    "clusterdb createdb createuser dropdb dropuser ecpg pg_amcheck pg_archivecleanup pg_basebackup pg_checksums pg_config "
    "pg_receivewal pg_recvlogical pg_rewind pg_test_fsync pg_test_timing pg_upgrade pg_verifybackup pg_waldump pgbench "
    "reindexdb vacuumdb"
).split()


def freeze():
    subprocess.run([
        sys.executable, "-m", "PyInstaller", "--noconfirm", "--clean", "--onedir", "--console", "--name", "rumia-server",
        "--distpath", str(WORK / "dist"), "--workpath", str(WORK / "work"), "--specpath", str(WORK),
        "--paths", str(ROOT),
        "--add-data", f"{ROOT / 'src' / 'web'}:src/web",
        "--add-data", f"{ROOT / 'db'}:db",
        "--add-data", f"{ROOT / 'src' / 'modules' / 'guide' / 'RUMIA.md'}:src/modules/guide",
        "--collect-submodules", "src",
        "--collect-submodules", "uvicorn",
        "--collect-data", "mcp",
        "--copy-metadata", "mcp",
        "--collect-all", "psycopg_binary",
        "--exclude-module", "pixeltable_pgserver",
        "--exclude-module", "tkinter",
        str(ROOT / "src" / "desktop.py"),
    ], check=True, cwd=ROOT)


def add_postgres():
    package = Path(importlib.util.find_spec("pixeltable_pgserver").submodule_search_locations[0])
    target = SERVER / "postgres" / package.name / "pginstall"
    libraries = package.with_name(f"{package.name}.libs")
    shutil.copytree(package / "pginstall", target, symlinks=True, ignore=shutil.ignore_patterns("include", "pkgconfig", "*.a", "*.lib"))
    for program in UNUSED_POSTGRES_PROGRAMS:
        (target / "bin" / f"{program}{SUFFIX}").unlink(missing_ok=True)
    if libraries.is_dir():
        shutil.copytree(libraries, SERVER / "postgres" / libraries.name, symlinks=True)


def pack():
    RESOURCES.mkdir(parents=True, exist_ok=True)
    with tarfile.open(ARCHIVE, "w:gz", compresslevel=6) as archive:
        archive.add(SERVER, arcname=".")
    with ARCHIVE.open("rb") as file:
        identity = hashlib.file_digest(file, "sha256").hexdigest()[:16]
    (RESOURCES / "rumia-server.id").write_text(identity)
    print(f"{ARCHIVE} · {ARCHIVE.stat().st_size / 1e6:.0f} MB · {identity}")


if __name__ == "__main__":
    freeze()
    add_postgres()
    pack()
