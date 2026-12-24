# Recall y top-K

**Top-K** es cuántos chunks devuelve cada búsqueda. **Recall** es qué parte de los chunks útiles terminaste trayendo.

## El dilema

- Con **top-K = 3**, el agente recibe poco texto y muy enfocado. Pero si el chunk correcto quedó cuarto, no lo ve.
- Con **top-K = 20**, casi seguro trae el correcto, pero también mucho relleno. El agente gasta contexto y se puede confundir.

No hay un número mágico. Depende de cómo estén cortadas tus notas y de qué tan específicas sean las preguntas.

## Cómo probarlo en Rumia

1. Abrí **Ajustes** (el engranaje abajo a la izquierda, o el botón "recall" de la barra de abajo).
2. Mové **Chunks por búsqueda** de 5 a 20.
3. Escribí una pregunta en **Probar el recall** y mirá en qué puesto aparece la nota que esperabas.
4. Activá **Usar este top-K aunque el agente pida otro número** para forzar el valor también cuando busca tu agente por MCP.

En **En vivo** vas a ver cada búsqueda del agente con "pidió 3 → top 20" cuando el valor está forzado.

## Una regla que funciona

Empezá con 5. Si el agente dice "no encontré" y la nota existe, subilo. Si trae mucha basura, bajalo o poné una [[Distancia coseno|distancia máxima]].

Ver también: [[Reranking]], [[Evaluar un RAG]].
