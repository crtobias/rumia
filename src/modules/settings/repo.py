from psycopg.types.json import Jsonb

ENSURE_TABLE = """
SELECT pg_advisory_xact_lock(4244);
CREATE TABLE IF NOT EXISTS settings (
  key   text PRIMARY KEY,
  value jsonb NOT NULL
)
"""


def ensure_table(conn):
    conn.execute(ENSURE_TABLE)


def read(conn, key: str) -> dict | None:
    row = conn.execute("SELECT value FROM settings WHERE key = %s", (key,)).fetchone()
    return row["value"] if row else None


def write(conn, key: str, value: dict):
    conn.execute("""INSERT INTO settings (key, value) VALUES (%s, %s)
                    ON CONFLICT (key) DO UPDATE SET value = excluded.value""", (key, Jsonb(value)))
