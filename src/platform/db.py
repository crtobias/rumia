from functools import cache

from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from src.platform.config import DATABASE_URL

MAX_CONNECTIONS = 12
CLOSE_IDLE_SECONDS = 120


@cache
def pool() -> ConnectionPool:
    return ConnectionPool(DATABASE_URL, min_size=1, max_size=MAX_CONNECTIONS, max_idle=CLOSE_IDLE_SECONDS,
                          kwargs={"row_factory": dict_row}, check=ConnectionPool.check_connection, open=True)


def connect():
    return pool().connection()


def to_vector(numbers: list[float]) -> str:
    return "[" + ",".join(str(n) for n in numbers) + "]"
