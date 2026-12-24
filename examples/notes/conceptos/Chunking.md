# Chunking

Chunking es cortar un documento en pedazos antes de indexarlo. Se busca y se devuelve por chunk, no por documento entero.

## Por qué no indexar el documento entero

Un documento largo habla de muchas cosas. Su embedding termina siendo un promedio borroso de todas, y no se parece mucho a ninguna pregunta concreta. Además, el agente tiene un límite de contexto: mejor darle tres párrafos justos que cuarenta páginas.

## Estrategias que trae Rumia

- **markdown:** corta por títulos (`##`). Es la mejor para notas, porque cada sección suele ser una idea.
- **paragraph:** corta por párrafos y los junta hasta un tamaño máximo. La que se usa para PDF.
- **fixed:** cortes de largo fijo con solapamiento. Sirve para texto sin estructura.
- **sentence:** agrupa oraciones.

## Tamaño

- Chunks muy chicos pierden contexto: "sí, eso funciona" no significa nada solo.
- Chunks muy grandes mezclan temas y bajan la precisión.
- Para notas, entre 500 y 2000 caracteres suele andar bien.

En la app podés ver cómo queda cortado un documento antes de subirlo y probar otra estrategia con "Cortar de nuevo".

Ver también: [[Embeddings]], [[Recall y top-K]].
