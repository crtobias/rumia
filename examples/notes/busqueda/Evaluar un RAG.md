# Evaluar un RAG

Cambiar el modelo, el chunking o el top-K "a ojo" engaña. Lo mejor es tener un set chico de preguntas con la respuesta esperada y medir.

## Armar el set

1. Escribí entre 10 y 30 preguntas reales, como las haría alguien que usa tus notas.
2. Para cada una, anotá qué documento debería aparecer.
3. Incluí preguntas difíciles: sinónimos, palabras exactas, preguntas que no tienen respuesta.

## Métricas simples

- **Hit@K:** ¿el documento correcto apareció entre los primeros K? Contá cuántas de 10.
- **MRR:** premia que aparezca más arriba. Si sale primero suma 1, segundo 0,5, tercero 0,33.

## Ejemplo real

Al pasar de nomic-embed-text a bge-m3 con un vault de notas en español, Hit@5 pasó de 6/10 a 8/10 y MRR de 0,60 a 0,75. Las dos preguntas que fallaban en ambos eran de "cómo hacer X" donde la respuesta estaba repartida en varias notas.

## Qué tocar según lo que falle

- No aparece nunca → revisá el [[Chunking]] o el modelo de [[Embeddings]].
- Aparece pero abajo → subí el [[Recall y top-K|top-K]] o sumá [[Reranking]].
- Aparece basura arriba → poné una [[Distancia coseno|distancia máxima]].
