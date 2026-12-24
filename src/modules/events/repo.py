from psycopg.types.json import Jsonb

CREATE_TABLE = """
CREATE TABLE IF NOT EXISTS events (
  id          serial PRIMARY KEY,
  source      text NOT NULL,
  tool        text NOT NULL,
  args        jsonb NOT NULL DEFAULT '{}',
  summary     text NOT NULL DEFAULT '',
  chunk_ids   int[] NOT NULL DEFAULT '{}',
  scores      real[] NOT NULL DEFAULT '{}',
  duration_ms int NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE events ADD COLUMN IF NOT EXISTS query_vector real[]
"""


CREATE_LOCK = 4242


def ensure_table(conn):
    conn.execute("SELECT pg_advisory_xact_lock(%s)", (CREATE_LOCK,))
    conn.execute(CREATE_TABLE)


def insert_event(conn, event: dict) -> dict:
    return conn.execute(
        """INSERT INTO events (source, tool, args, summary, chunk_ids, scores, duration_ms, query_vector)
           VALUES (%s, %s, %s, %s, %s, %s, %s, %s) RETURNING *""",
        (event["source"], event["tool"], Jsonb(event["args"]), event["summary"],
         event["chunk_ids"], event["scores"], event["duration_ms"], event.get("query_vector")),
    ).fetchone()


def events_after(conn, after_id: int, limit: int) -> list[dict]:
    return conn.execute(
        "SELECT * FROM events WHERE id > %s ORDER BY id LIMIT %s", (after_id, limit)
    ).fetchall()


def latest_events(conn, limit: int) -> list[dict]:
    rows = conn.execute("SELECT * FROM events ORDER BY id DESC LIMIT %s", (limit,)).fetchall()
    return list(reversed(rows))
