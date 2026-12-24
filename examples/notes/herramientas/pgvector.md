# pgvector

pgvector es una extensión de Postgres que agrega el tipo `vector` y operadores para buscar por cercanía. Rumia la usa para no sumar otra base de datos: documentos, chunks, trabajos y eventos viven en el mismo Postgres.

## Lo básico

```sql
CREATE EXTENSION vector;
CREATE TABLE chunks (id bigserial, text text, embedding vector(1024));
CREATE INDEX ON chunks USING hnsw (embedding vector_cosine_ops);

SELECT text, embedding <=> '[...]' AS distance
FROM chunks ORDER BY distance LIMIT 5;
```

`<=>` es la [[Distancia coseno]]. También existen `<->` (euclídea) y `<#>` (producto interno).

## Por qué Postgres y no una base vectorial aparte

- Transacciones: el documento y sus chunks se guardan juntos o no se guarda nada.
- Filtros normales con `WHERE` (por carpeta, por fecha) en la misma consulta.
- Una sola cosa para respaldar.

Para cientos de miles de chunks anda muy bien con [[HNSW]]. Recién con decenas de millones conviene mirar algo especializado.
