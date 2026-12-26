# Rumia: guía para agentes

Rumia es una carpeta común con notas (`.md`), imágenes, PDF y scripts. Encima tiene un buscador por significado (vectores) y un grafo de links. **La verdad son los archivos**; el índice se actualiza solo.

Si la carpeta tiene su propio `AGENTS.md`, `CLAUDE.md` o `wiki.md`, seguí esas reglas.

## Cómo entrar
- **Por carpeta:** leé y escribí los archivos como siempre. Rumia ve los cambios.
- **Por MCP:** usá las herramientas de abajo. Las rutas son relativas a la carpeta (`ideas/app.md`).

## Buscar: elegí una
- Tenés una idea pero no sabés dónde está → `search` (vectores).
- Tenés una nota y querés lo relacionado → `graph` (links y parecidas).
- Buscás una palabra exacta, un nombre o un ID → `grep`.
- Querés ver qué hay en una carpeta → `list_files`.

Después abrí solo lo que necesitás con `read_file` (`offset` y `limit` para notas largas). No leas todo.

## Guardar
- **Nota nueva:** buscá primero si ya existe. Después `write_file`.
- **Cambio chico:** `edit_file`. **Sumar al final:** `write_file` con `append`.
- **Scripts:** `write_file` con su extensión (`scripts/backup.py`). Rumia los guarda, no los ejecuta: corrélos con tu terminal.
- **Imágenes y PDF:** si llegás al disco, copialos a la carpeta: no gasta tokens. Si no, `save_file`.
- **Imagen sin describir:** no aparece en `search`. Mirala con `read_file` y guardá qué muestra con `describe_image`. Las pendientes salen con `list_files(undescribed_images=true)`.
- **Mover o borrar:** `move` y `delete` (va a `.trash`, se puede recuperar).
- **Tareas con fecha:** `agenda_list`, `agenda_add`, `agenda_update`.

## Reglas
- Un tema por nota, corta y con título claro.
- Un dato vive en un solo lugar; el resto lo linkea.
- Linkeá con `[[Nombre de la nota]]`: eso arma el grafo.
- Nunca guardes contraseñas ni claves.
