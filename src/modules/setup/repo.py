from src.modules.settings import repo as settings

KEY = "setup"


def read(conn) -> dict | None:
    return settings.read(conn, KEY)


def write(conn, value: dict):
    settings.write(conn, KEY, value)
