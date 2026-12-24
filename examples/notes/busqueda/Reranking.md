# Reranking

Reranking es un segundo paso después de la búsqueda: traés muchos candidatos (por ejemplo 30) y un modelo más preciso los vuelve a ordenar para quedarte con los mejores 5.

## Por qué hace falta

El embedding de la pregunta y el del chunk se calculan por separado, sin mirarse entre sí. Un **cross-encoder** (el modelo de rerank) lee la pregunta y el chunk juntos, así que juzga mucho mejor si de verdad responde. Es más lento, por eso se usa solo sobre pocos candidatos.

## Cómo se combina con el top-K

1. Búsqueda vectorial con [[Recall y top-K|top-K]] alto (20 a 50) para no perder nada.
2. Rerank de esos candidatos.
3. Al agente le llegan solo los primeros 3 a 5.

Así tenés el recall de un top-K grande con la precisión de uno chico.

## Modelos

`bge-reranker-v2-m3` combina bien con bge-m3 y corre local. Rumia todavía no trae rerank: es la mejora natural después de la [[Búsqueda híbrida]].
