# Ollama

Ollama corre modelos en tu máquina. Rumia lo usa solo para los [[Embeddings]]: nada sale de tu computadora.

## Instalación

1. Instalá Ollama desde ollama.com.
2. Bajá el modelo: `ollama pull bge-m3` (unos 1,2 GB).
3. Dejalo corriendo. Rumia lo busca en `http://localhost:11434`.

## Velocidad

En una Mac con chip M, bge-m3 embebe unos 13 chunks por segundo al indexar y una pregunta en unos 30 ms. Un vault de 1.500 notas tarda alrededor de 15 minutos la primera vez; después solo se procesan las notas que cambian.

## Cambiar de modelo

Cambiá `EMBED_MODEL` en el `.env`, ajustá `vector(…)` en `db/schema.sql` al largo que da el modelo y reprocesá todo. Mezclar vectores de dos modelos distintos da resultados sin sentido.
