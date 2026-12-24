ENSURE_TABLE = """
SELECT pg_advisory_xact_lock(4245);
CREATE TABLE IF NOT EXISTS agenda_items (
  id         serial PRIMARY KEY,
  title      text NOT NULL,
  day        date NOT NULL,
  time       text,
  done       boolean NOT NULL DEFAULT false,
  created_by text NOT NULL DEFAULT 'app',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS agenda_items_day ON agenda_items (day)
"""

COLUMNS = "id, title, day::text AS day, time, done, created_by"


def ensure_table(conn):
    conn.execute(ENSURE_TABLE)


def between(conn, first_day: str, last_day: str) -> list[dict]:
    return conn.execute(
        f"SELECT {COLUMNS} FROM agenda_items WHERE day BETWEEN %s AND %s ORDER BY day, time NULLS FIRST, id",
        (first_day, last_day),
    ).fetchall()


def insert(conn, title: str, day: str, time: str | None, created_by: str) -> dict:
    return conn.execute(
        f"INSERT INTO agenda_items (title, day, time, created_by) VALUES (%s, %s, %s, %s) RETURNING {COLUMNS}",
        (title, day, time, created_by),
    ).fetchone()


def update(conn, item_id: int, changes: dict) -> dict | None:
    assignments = ", ".join(f"{column} = %s" for column in changes)
    return conn.execute(
        f"UPDATE agenda_items SET {assignments} WHERE id = %s RETURNING {COLUMNS}",
        (*changes.values(), item_id),
    ).fetchone()


def delete(conn, item_id: int) -> bool:
    return conn.execute("DELETE FROM agenda_items WHERE id = %s", (item_id,)).rowcount > 0
