# Embeddings

Un embedding es una lista de números que representa el significado de un texto. Textos que dicen cosas parecidas quedan con números parecidos, aunque usen palabras distintas.

## Ejemplo

"¿Cómo reseteo la contraseña?" y "Olvidé mi clave, ¿qué hago?" no comparten casi palabras, pero sus embeddings quedan muy cerca. Esa es la gracia: buscar por significado y no por coincidencia exacta.

## Dimensiones

Cada modelo produce vectores de un largo fijo. Rumia usa **bge-m3**, que da 1024 números por texto y entiende bien el español. `nomic-embed-text` da 768 y está más pensado para inglés.

Para dibujarlos, Rumia baja esas 1024 dimensiones a 3 con PCA. Es una aproximación: dos puntos cerca en el cubo suelen estar cerca de verdad, pero no siempre.

## Reglas prácticas

- Usá el **mismo modelo** para indexar y para buscar. Si cambiás de modelo, hay que reprocesar todo.
- Algunos modelos piden prefijos distintos para documentos y preguntas (nomic usa `search_document:` y `search_query:`).
- Sumarle al chunk el título de su documento mejora mucho la búsqueda: el chunk "Paso 3: reiniciá el router" sin contexto no dice de qué router habla.

Ver también: [[Distancia coseno]], [[Chunking]].
