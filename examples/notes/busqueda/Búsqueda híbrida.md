# Búsqueda híbrida

La búsqueda por [[Embeddings]] entiende significado, pero a veces falla con palabras exactas: un código de error, un número de pedido, un apellido poco común. La búsqueda por palabras clave (BM25, full-text) es al revés: encuentra el término exacto pero no entiende sinónimos.

Híbrida es hacer las dos y mezclar los resultados.

## Cómo se mezclan

La forma más común es **Reciprocal Rank Fusion (RRF)**: cada resultado suma puntos según el puesto en el que salió en cada lista. Lo que aparece arriba en las dos gana.

## Cuándo conviene

- Documentación técnica con códigos (`ERR_502`, `v2.3.1`).
- Nombres propios y siglas.
- Preguntas muy cortas de una sola palabra.

## Estado en Rumia

Hoy Rumia busca solo por vectores. Sumar full-text de Postgres (`tsvector`) y RRF es una buena próxima mejora.

Ver también: [[Reranking]], [[Qué es RAG]].
