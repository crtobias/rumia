import psycopg
from psycopg.rows import dict_row

from src.platform.config import DATABASE_URL


def connect():
    return psycopg.connect(DATABASE_URL, row_factory=dict_row)


def to_vector(numbers: list[float]) -> str:
    return "[" + ",".join(str(n) for n in numbers) + "]"
