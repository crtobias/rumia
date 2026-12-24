# Distancia coseno

Para saber qué tan parecidos son dos embeddings, Rumia mide la distancia coseno: compara hacia dónde apuntan los dos vectores, sin importar su largo.

## Cómo leer el número

- **0** = apuntan exactamente al mismo lado: mismo significado.
- **0,3 a 0,5** = bastante parecidos. La mayoría de los buenos resultados caen acá.
- **0,6 o más** = poco que ver.
- **1** = nada en común.

Los números exactos dependen del modelo. Con bge-m3, un resultado útil suele estar por debajo de 0,5.

## Distancia máxima

Además del [[Recall y top-K|top-K]], en Ajustes podés poner una distancia máxima. Así, aunque pidas 20 chunks, solo vuelven los que realmente se parecen. Sirve para que el agente no reciba relleno cuando la pregunta no tiene buena respuesta en tus notas.

## En el cubo

En el Vector 3D, los rayos naranjas van de la pregunta (la estrella) a cada chunk encontrado. La lista de la derecha muestra la distancia real de cada uno, que es la que importa: la del dibujo es aproximada.

Ver también: [[Embeddings]], [[HNSW]].
