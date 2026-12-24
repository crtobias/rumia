CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE documents (
  id          serial PRIMARY KEY,
  name        text NOT NULL,
  mime        text NOT NULL,
  size        bigint NOT NULL,
  storage_key text NOT NULL,
  chunking    jsonb NOT NULL DEFAULT '{"strategy": "fixed", "size": 800, "overlap": 150}',
  content_hash text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE jobs (
  id          serial PRIMARY KEY,
  document_id int NOT NULL REFERENCES documents ON DELETE CASCADE,
  status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'done', 'failed')),
  worker      text,
  error       text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE chunks (
  id          serial PRIMARY KEY,
  document_id int NOT NULL REFERENCES documents ON DELETE CASCADE,
  position    int NOT NULL,
  kind        text NOT NULL DEFAULT 'text' CHECK (kind IN ('text', 'image')),
  text        text NOT NULL,
  location    jsonb NOT NULL DEFAULT '{}',
  embedding   vector(1024) NOT NULL
);

CREATE INDEX ON chunks USING hnsw (embedding vector_cosine_ops);

CREATE TABLE events (
  id          serial PRIMARY KEY,
  source      text NOT NULL,
  tool        text NOT NULL,
  args        jsonb NOT NULL DEFAULT '{}',
  summary     text NOT NULL DEFAULT '',
  chunk_ids   int[] NOT NULL DEFAULT '{}',
  scores      real[] NOT NULL DEFAULT '{}',
  duration_ms int NOT NULL DEFAULT 0,
  query_vector real[],
  created_at  timestamptz NOT NULL DEFAULT now()
);
