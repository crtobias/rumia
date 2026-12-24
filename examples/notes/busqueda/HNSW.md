# HNSW

HNSW (Hierarchical Navigable Small World) es el índice que usa [[pgvector]] para buscar vectores rápido. Sin índice, cada búsqueda compara la pregunta contra todos los chunks; con 100.000 chunks eso ya se nota.

## Cómo funciona, en una idea

Arma un grafo donde cada chunk está conectado con sus vecinos más parecidos, en varios niveles: arriba pocos nodos con saltos largos, abajo todos con saltos cortos. Buscar es bajar por esos niveles acercándose a la pregunta, como buscar una calle yendo primero al barrio.

## Lo que hay que saber

- Es **aproximado**: casi siempre trae los más cercanos, pero no está garantizado.
- `ef_search` es cuántos candidatos revisa. Por defecto son 40, así que pedir más de 40 resultados devolvía menos. Rumia lo sube solo cuando el [[Recall y top-K|top-K]] es alto.
- Ocupa memoria: el índice vive mejor en RAM.

## Alternativas

- **IVFFlat:** agrupa los vectores en listas. Más liviano de construir, algo menos preciso.
- **Búsqueda exacta:** sin índice. Para menos de unos miles de chunks anda perfecto.
