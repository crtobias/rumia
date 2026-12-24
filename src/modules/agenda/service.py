import re
from datetime import date

from src.modules.agenda import repo
from src.platform.db import connect

EDITABLE = ("title", "day", "time", "done")
TIME_FORMAT = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")
MAX_TITLE = 200


def ensure_table():
    with connect() as conn:
        repo.ensure_table(conn)


def clean_day(value) -> str:
    return date.fromisoformat(str(value or date.today().isoformat())).isoformat()


def clean_time(value) -> str | None:
    if value in (None, ""):
        return None
    if not TIME_FORMAT.match(str(value)):
        raise ValueError("La hora va como HH:MM")
    return str(value)


def clean_title(value) -> str:
    title = str(value or "").strip()
    if not title:
        raise ValueError("Falta el título")
    return title[:MAX_TITLE]


def items(first_day: str | None = None, last_day: str | None = None) -> list[dict]:
    first = clean_day(first_day)
    with connect() as conn:
        return repo.between(conn, first, clean_day(last_day or first))


def add(title: str, day: str | None = None, time: str | None = None, created_by: str = "app") -> dict:
    with connect() as conn:
        return repo.insert(conn, clean_title(title), clean_day(day), clean_time(time), created_by)


def change(item_id: int, values: dict) -> dict | None:
    cleaners = {"title": clean_title, "day": clean_day, "time": clean_time, "done": bool}
    changes = {key: cleaners[key](value) for key, value in values.items() if key in EDITABLE}
    if not changes:
        raise ValueError("Nada para cambiar")
    with connect() as conn:
        return repo.update(conn, item_id, changes)


def remove(item_id: int) -> bool:
    with connect() as conn:
        return repo.delete(conn, item_id)
