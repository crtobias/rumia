# Qué es RAG

RAG (Retrieval-Augmented Generation) es darle a un modelo de lenguaje la información justa antes de que responda. En vez de confiar en lo que el modelo memorizó al entrenarse, buscás en tus documentos los pedazos que hablan de la pregunta y se los pasás como contexto.

## Las tres etapas

1. **Indexar:** cortás cada documento en [[Chunking|chunks]], calculás el [[Embeddings|embedding]] de cada uno y los guardás en una [[pgvector|base vectorial]].
2. **Buscar:** calculás el embedding de la pregunta y traés los chunks más cercanos. Cuántos traés es el [[Recall y top-K|top-K]].
3. **Generar:** el agente lee esos chunks y escribe la respuesta citándolos.

## Por qué sirve

- El modelo responde con datos tuyos y actualizados, sin reentrenarlo.
- Podés ver de dónde salió cada respuesta: cada chunk apunta a su documento.
- Si la respuesta es mala, casi siempre el problema está en la búsqueda, no en el modelo. Por eso Rumia muestra la búsqueda en vivo.

## Dónde falla

- Chunks mal cortados que parten una idea a la mitad.
- Un top-K muy chico que deja afuera el chunk correcto.
- Preguntas con palabras exactas (códigos, nombres raros) donde la [[Búsqueda híbrida]] anda mejor.
