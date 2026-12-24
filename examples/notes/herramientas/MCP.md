# MCP

MCP (Model Context Protocol) es la forma estándar de darle herramientas a un agente como Claude. Rumia expone un servidor MCP en `http://localhost:8001/mcp` y el agente lo usa para buscar en tus notas.

## Herramientas que ofrece Rumia

- `search_chunks(query, limit)`: busca los chunks más parecidos. Sin `limit`, usa el [[Recall y top-K|top-K]] que elegiste en la app.
- `read_document(document_id)`: lee un documento entero cuando un chunk no alcanza.
- `list_documents()`: lista lo que hay indexado.
- `add_document(name, text)`: guarda una nota nueva.
- `preview_chunking` y `reprocess_document`: prueban y cambian el [[Chunking]].

## Conectarlo a Claude Code

El repo trae un `.mcp.json`. Con el backend levantado, abrí Claude Code en la carpeta y aceptá el servidor `rumia`. Después pedile: "buscá en rumia qué es el reranking".

## Verlo en vivo

Cada llamada queda registrada. En la vista **En vivo** ves la pregunta como una estrella en el cubo, los rayos hacia los chunks que volvieron y el recorrido Claude → MCP → Embeddings → pgvector → Storage.
